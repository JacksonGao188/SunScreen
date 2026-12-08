//! macOS location permission + one-shot coordinate lookup via CoreLocation.
//!
//! The request is only made after an explicit user action in the UI. The
//! coordinate never leaves the device; it is used solely for local sunrise /
//! sunset math.

use std::cell::RefCell;
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::Mutex;
use std::time::Duration;

use objc2::rc::{Allocated, Retained};
use objc2::runtime::ProtocolObject;
use objc2::{define_class, msg_send, AnyThread, DefinedClass};
use objc2_core_location::{
    kCLLocationAccuracyKilometer, CLAuthorizationStatus, CLLocation, CLLocationManager,
    CLLocationManagerDelegate,
};
use objc2_foundation::{ns_string, NSArray, NSBundle, NSError, NSObject, NSObjectProtocol};
use serde::Serialize;
use tauri::AppHandle;

use crate::error::{codes, AppError, AppResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemLocation {
    pub latitude: f64,
    pub longitude: f64,
    pub accuracy: f64,
}

enum LocationFailure {
    Denied,
    Unavailable(String),
}

type LocationOutcome = Result<(f64, f64, f64), LocationFailure>;

struct LocationIvars {
    sender: Mutex<Option<Sender<LocationOutcome>>>,
    requested: Mutex<bool>,
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements; no Drop is implemented.
    #[unsafe(super(NSObject))]
    #[name = "SunScreenLocationDelegate"]
    #[ivars = LocationIvars]
    struct LocationDelegate;

    impl LocationDelegate {
        #[unsafe(method_id(init))]
        fn init(this: Allocated<Self>) -> Retained<Self> {
            let this = this.set_ivars(LocationIvars {
                sender: Mutex::new(None),
                requested: Mutex::new(false),
            });
            unsafe { msg_send![super(this), init] }
        }
    }

    unsafe impl NSObjectProtocol for LocationDelegate {}

    unsafe impl CLLocationManagerDelegate for LocationDelegate {
        // SAFETY: selector and signature match the protocol.
        #[unsafe(method(locationManagerDidChangeAuthorization:))]
        fn authorization_changed(&self, manager: &CLLocationManager) {
            let status = unsafe { manager.authorizationStatus() };
            if status == CLAuthorizationStatus::AuthorizedAlways
                || status == CLAuthorizationStatus::AuthorizedWhenInUse
            {
                self.request_location(manager);
            } else if status == CLAuthorizationStatus::Denied
                || status == CLAuthorizationStatus::Restricted
            {
                self.finish(Err(LocationFailure::Denied));
            }
        }

        // SAFETY: selector and signature match the protocol.
        #[unsafe(method(locationManager:didUpdateLocations:))]
        fn did_update(&self, _manager: &CLLocationManager, locations: &NSArray<CLLocation>) {
            if locations.count() == 0 {
                return;
            }
            let location = locations.objectAtIndex(0);
            let coordinate = unsafe { location.coordinate() };
            let accuracy = unsafe { location.horizontalAccuracy() };
            self.finish(Ok((coordinate.latitude, coordinate.longitude, accuracy)));
        }

        // SAFETY: selector and signature match the protocol.
        #[unsafe(method(locationManager:didFailWithError:))]
        fn did_fail(&self, _manager: &CLLocationManager, error: &NSError) {
            self.finish(Err(LocationFailure::Unavailable(
                error.localizedDescription().to_string(),
            )));
        }
    }
);

impl LocationDelegate {
    fn new() -> Retained<Self> {
        let this = Self::alloc().set_ivars(LocationIvars {
            sender: Mutex::new(None),
            requested: Mutex::new(false),
        });
        unsafe { msg_send![super(this), init] }
    }

    fn set_sender(&self, sender: Sender<LocationOutcome>) {
        *self
            .ivars()
            .sender
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(sender);
    }

    fn finish(&self, outcome: LocationOutcome) {
        let sender = self
            .ivars()
            .sender
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take();
        if let Some(sender) = sender {
            let _ = sender.send(outcome);
        }
    }

    fn request_location(&self, manager: &CLLocationManager) {
        let mut requested = self
            .ivars()
            .requested
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if !*requested {
            *requested = true;
            unsafe { manager.requestLocation() };
        }
    }
}

thread_local! {
    /// Keeps the manager and delegate alive while CoreLocation is working.
    /// CLLocationManager.delegate is a weak reference.
    static ACTIVE_REQUEST: RefCell<Option<(Retained<CLLocationManager>, Retained<LocationDelegate>)>> =
        const { RefCell::new(None) };
}

/// Location permission needs an `NSLocationWhenInUseUsageDescription` string.
///
/// macOS reads it from the app bundle's `Info.plist`, but for a bare executable
/// it reads the Info.plist that Tauri embeds into the `__TEXT,__info_plist`
/// section on macOS development builds. Checking the running bundle's info
/// dictionary therefore works for both `SunScreen.app` and `tauri dev`, unlike
/// a path check on `.app/Contents/MacOS/`.
pub fn is_supported() -> bool {
    let Some(info) = NSBundle::mainBundle().infoDictionary() else {
        return false;
    };
    info.objectForKey(ns_string!("NSLocationWhenInUseUsageDescription"))
        .is_some()
        || info
            .objectForKey(ns_string!("NSLocationUsageDescription"))
            .is_some()
}

pub fn get_location(app: &AppHandle) -> AppResult<SystemLocation> {
    if !is_supported() {
        return Err(AppError::unsupported(
            "Location Services is unavailable: this build has no NSLocationWhenInUseUsageDescription. Rebuild the app so the Info.plist is embedded.",
        ));
    }

    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || start_request(sender))
        .map_err(|err| AppError::system(format!("Failed to start location request: {err}")))?;

    match receiver.recv_timeout(Duration::from_secs(60)) {
        Ok(Ok((latitude, longitude, accuracy))) => Ok(SystemLocation {
            latitude,
            longitude,
            accuracy,
        }),
        Ok(Err(LocationFailure::Denied)) => Err(AppError::new(
            codes::PERMISSION_DENIED,
            "Location permission was denied. Enable Location Services for SunScreen in System Settings → Privacy & Security → Location Services.",
        )),
        Ok(Err(LocationFailure::Unavailable(message))) => Err(AppError::system(message)),
        Err(RecvTimeoutError::Timeout) => Err(AppError::system(
            "Timed out while waiting for the system location. Check Location Services and try again.",
        )),
        Err(RecvTimeoutError::Disconnected) => {
            Err(AppError::system("The location request was interrupted."))
        }
    }
}

fn start_request(sender: Sender<LocationOutcome>) {
    ACTIVE_REQUEST.with(|slot| {
        if let Some((manager, _)) = slot.borrow_mut().take() {
            unsafe { manager.stopUpdatingLocation() };
        }
    });

    unsafe {
        let manager = CLLocationManager::new();
        let status = manager.authorizationStatus();

        if status == CLAuthorizationStatus::Denied
            || status == CLAuthorizationStatus::Restricted
        {
            let _ = sender.send(Err(LocationFailure::Denied));
            return;
        }

        manager.setDesiredAccuracy(kCLLocationAccuracyKilometer);
        let delegate = LocationDelegate::new();
        delegate.set_sender(sender);
        let protocol: &ProtocolObject<dyn CLLocationManagerDelegate> =
            ProtocolObject::from_ref(&*delegate);
        manager.setDelegate(Some(protocol));

        ACTIVE_REQUEST.with(|slot| {
            *slot.borrow_mut() = Some((manager.clone(), delegate.clone()));
        });

        if status == CLAuthorizationStatus::NotDetermined {
            manager.requestWhenInUseAuthorization();
        } else {
            delegate.request_location(&manager);
        }
    }
}
