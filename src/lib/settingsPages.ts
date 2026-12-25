export interface SettingsPage {
  id: string;
  name: string;
  subtitle: string;
  keywords: string;
  uri: string;
}

export const WINDOWS_SETTINGS_PAGES: SettingsPage[] = [
  { id: "display", name: "Display", subtitle: "Resolution, scale, brightness, night light", keywords: "display monitor screen resolution scale brightness night light hdr refresh rate", uri: "ms-settings:display" },
  { id: "sound", name: "Sound", subtitle: "Volume, output and input devices", keywords: "sound audio volume speaker speakers headphones microphone output input", uri: "ms-settings:sound" },
  { id: "notifications", name: "Notifications", subtitle: "Notification settings and focus assist", keywords: "notifications alerts banners focus assist do not disturb quiet hours", uri: "ms-settings:notifications" },
  { id: "power", name: "Power & Battery", subtitle: "Sleep, battery saver and power mode", keywords: "power battery sleep saver energy plan", uri: "ms-settings:powersleep" },
  { id: "storage", name: "Storage", subtitle: "Storage usage and cleanup", keywords: "storage disk space cleanup sense", uri: "ms-settings:storagesense" },
  { id: "bluetooth", name: "Bluetooth & Devices", subtitle: "Pair and manage Bluetooth devices", keywords: "bluetooth devices pair mouse keyboard printer touchpad", uri: "ms-settings:bluetooth" },
  { id: "wifi", name: "Wi-Fi", subtitle: "Wireless networks and Wi-Fi settings", keywords: "wifi wi-fi wireless network internet connection", uri: "ms-settings:network-wifi" },
  { id: "network", name: "Network & Internet", subtitle: "Status, Ethernet, proxy and VPN", keywords: "network internet ethernet status vpn proxy dns", uri: "ms-settings:network-status" },
  { id: "airplane", name: "Airplane Mode", subtitle: "Wireless radios on or off", keywords: "airplane mode flight wireless", uri: "ms-settings:network-airplanemode" },
  { id: "default-apps", name: "Default Apps", subtitle: "Choose default apps and file associations", keywords: "default apps browser mail file associations", uri: "ms-settings:defaultapps" },
  { id: "installed-apps", name: "Installed Apps", subtitle: "Uninstall and manage installed apps", keywords: "installed apps uninstall programs features remove", uri: "ms-settings:appsfeatures" },
  { id: "startup-apps", name: "Startup Apps", subtitle: "Control apps that start with Windows", keywords: "startup apps boot launch login", uri: "ms-settings:startupapps" },
  { id: "windows-update", name: "Windows Update", subtitle: "Check for Windows updates", keywords: "windows update upgrade patch", uri: "ms-settings:windowsupdate" },
  { id: "windows-security", name: "Windows Security", subtitle: "Virus protection and firewall", keywords: "windows security defender virus firewall protection", uri: "ms-settings:windowsdefender" },
  { id: "about", name: "About This PC", subtitle: "Device specifications and Windows edition", keywords: "about system info specs device hardware windows version", uri: "ms-settings:about" },
  { id: "date-time", name: "Date & Time", subtitle: "Clock, time zone and calendar", keywords: "date time clock timezone calendar", uri: "ms-settings:dateandtime" },
  { id: "language", name: "Language & Region", subtitle: "Language, keyboard layout and region", keywords: "language region locale keyboard layout format", uri: "ms-settings:regionlanguage" },
  { id: "keyboard", name: "Keyboard", subtitle: "Keyboard repeat rate and input settings", keywords: "keyboard typing input repeat", uri: "ms-settings:keyboard" },
  { id: "touchpad", name: "Touchpad", subtitle: "Touchpad gestures and sensitivity", keywords: "touchpad mouse trackpad gestures", uri: "ms-settings:devices-touchpad" },
  { id: "printers", name: "Printers & Scanners", subtitle: "Printers and scanners", keywords: "printers scanners print scan fax", uri: "ms-settings:printers" },
  { id: "cameras", name: "Cameras", subtitle: "Camera privacy and devices", keywords: "camera webcam privacy", uri: "ms-settings:privacy-webcam" },
  { id: "microphone", name: "Microphone Privacy", subtitle: "Microphone access and permissions", keywords: "microphone mic privacy permissions", uri: "ms-settings:privacy-microphone" },
  { id: "location", name: "Location Privacy", subtitle: "Location access and permissions", keywords: "location privacy gps permissions", uri: "ms-settings:privacy-location" },
  { id: "clipboard", name: "Clipboard Settings", subtitle: "Windows clipboard history and sync", keywords: "clipboard history sync copy paste", uri: "ms-settings:clipboard" },
  { id: "personalization", name: "Personalization", subtitle: "Colors, themes and background", keywords: "personalization colors theme dark light background wallpaper", uri: "ms-settings:personalization" },
  { id: "taskbar", name: "Taskbar", subtitle: "Taskbar behavior and system tray", keywords: "taskbar tray icons system", uri: "ms-settings:taskbar" },
  { id: "accessibility", name: "Accessibility", subtitle: "Narrator, magnifier, contrast and more", keywords: "accessibility ease of access narrator magnifier contrast", uri: "ms-settings:easeofaccess" },
  { id: "recovery", name: "Recovery", subtitle: "Reset this PC and advanced startup", keywords: "recovery reset advanced startup restore", uri: "ms-settings:recovery" },
  { id: "developers", name: "For Developers", subtitle: "Developer mode and terminal settings", keywords: "developers developer mode dev", uri: "ms-settings:developers" },
  { id: "gaming", name: "Gaming", subtitle: "Game Bar, captures and game mode", keywords: "gaming game mode game bar captures", uri: "ms-settings:gaming-gamemode" },
  { id: "accounts", name: "Accounts", subtitle: "Your account, email and sign-in options", keywords: "accounts user profile email sign in", uri: "ms-settings:yourinfo" },
  { id: "apps", name: "Apps & Features", subtitle: "Installed apps and optional features", keywords: "apps features optional", uri: "ms-settings:appsfeatures" },
];
