# v15.1 desktop startup fix

This patch makes the packaged Windows companion more robust when launched after installation.

- Disables ASAR packaging so the native ESM companion core loads from normal files in packaged builds.
- Moves companion-core loading inside guarded startup code so packaging errors show a Windows error dialog instead of exiting silently.
- Creates the main window before the system tray, so a tray initialization problem cannot prevent the UI from appearing.
- Adds a persistent startup diagnostic log at `%USERPROFILE%\\.cs-match-tracker\\desktop-companion.log`.
- Adds renderer/startup crash logging and better second-instance window restoration.
- Bumps the desktop companion package to 1.0.1.
