class PWAManager {
    constructor() {
        this.isProduction = window.location.protocol === 'https:';
        this.baseURL = this.isProduction 
            ? 'https://your-railway-app.railway.app'
            : window.location.origin;
        this.deferredPrompt = null;
        this.init();
    }

    init() {
        this.registerServiceWorker();
        this.setupInstallPrompt();
        console.log('PWAManager initialized');
    }

    registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js')
                    .then((registration) => {
                        console.log('SW registered: ', registration);
                    })
                    .catch((registrationError) => {
                        console.log('SW registration failed: ', registrationError);
                    });
            });
        }
    }

    setupInstallPrompt() {
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            this.deferredPrompt = e;
            this.showInstallButton();
        });

        window.addEventListener('appinstalled', () => {
            console.log('PWA was installed');
            this.hideInstallButton();
        });
    }

    showInstallButton() {
        const installButton = document.getElementById('install-button');
        if (installButton) {
            installButton.style.display = 'block';
            installButton.addEventListener('click', () => this.installApp());
        }
    }

    hideInstallButton() {
        const installButton = document.getElementById('install-button');
        if (installButton) {
            installButton.style.display = 'none';
        }
    }

    installApp() {
        if (this.deferredPrompt) {
            this.deferredPrompt.prompt();
            this.deferredPrompt.userChoice.then((choiceResult) => {
                if (choiceResult.outcome === 'accepted') {
                    console.log('User accepted the install prompt');
                } else {
                    console.log('User dismissed the install prompt');
                }
                this.deferredPrompt = null;
            });
        }
    }

    checkPWAStatus() {
        // Check if app is installed
        if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
            console.log('App is running in standalone mode');
            return true;
        }
        return false;
    }
}

// Initialize PWA Manager
let pwaManager;

document.addEventListener('DOMContentLoaded', () => {
    pwaManager = new PWAManager();
});

// Update your service worker registration and cache handling

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        const swUrl = '/sw.js';
        navigator.serviceWorker.register(swUrl)
            .then((registration) => {
                console.log('SW registered: ', registration);
            })
            .catch((registrationError) => {
                console.log('SW registration failed: ', registrationError);
            });
    });
}

// Install prompt handling
let deferredPrompt;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    
    // Show install button if it exists
    const installButton = document.getElementById('install-button');
    if (installButton) {
        installButton.style.display = 'block';
        
        installButton.addEventListener('click', () => {
            installButton.style.display = 'none';
            deferredPrompt.prompt();
            
            deferredPrompt.userChoice.then((choiceResult) => {
                if (choiceResult.outcome === 'accepted') {
                    console.log('User accepted the install prompt');
                } else {
                    console.log('User dismissed the install prompt');
                }
                deferredPrompt = null;
            });
        });
    }
});

// Add install button to UI
function addInstallButton() {
    const installButton = document.createElement('button');
    installButton.id = 'install-button';
    installButton.innerHTML = '<i class="fas fa-download"></i> Install App';
    installButton.className = 'install-btn';
    installButton.style.display = 'none';
    
    document.body.appendChild(installButton);
}

// Call addInstallButton on DOM load
document.addEventListener('DOMContentLoaded', () => {
    addInstallButton();
});

// Enable offline functionality
function enableOfflineMode() {
    window.addEventListener('online', () => {
        showConnectionStatus('online');
    });

    window.addEventListener('offline', () => {
        showConnectionStatus('offline');
    });
}

// Show connection status
function showConnectionStatus(status) {
    const statusElement = document.getElementById('connection-status') || createStatusElement();
    statusElement.textContent = status === 'online' ? 'Back online' : 'You are offline';
    statusElement.className = `connection-status ${status}`;
    statusElement.style.display = 'block';
    
    setTimeout(() => {
        statusElement.style.display = 'none';
    }, 3000);
}

// Create status element
function createStatusElement() {
    const statusElement = document.createElement('div');
    statusElement.id = 'connection-status';
    statusElement.className = 'connection-status';
    document.body.appendChild(statusElement);
    return statusElement;
}

// Check if app is running as PWA
function isPWA() {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.navigator.standalone ||
           document.referrer.includes('android-app://');
}

// Show update notification
function showUpdateNotification() {
    if (confirm('A new version is available. Would you like to update?')) {
        window.location.reload();
    }
}

// Enhanced install prompt handling
function handleInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e) => {
        console.log('beforeinstallprompt event fired');
        e.preventDefault();
        deferredPrompt = e;
        showInstallButton();
        
        // Also show in console for debugging
        console.log('Install prompt is ready');
    });

    window.addEventListener('appinstalled', () => {
        console.log('PWA was installed');
        hideInstallButton();
        deferredPrompt = null;
    });
}
