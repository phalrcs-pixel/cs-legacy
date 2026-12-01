# v15.2 desktop startup fix

- Removed the single-instance startup gate that could silently exit before a window appeared.
- Removed top-level startup await and switched to an explicit `app.whenReady().then(...)` startup path.
- The desktop window is now created before the companion runtime starts.
- Runtime failures (including port 4177 already in use) keep the window open and show a visible diagnostic message.
- Added detailed startup checkpoints to `%USERPROFILE%\.cs-match-tracker\desktop-companion.log`.
- Version bumped to 1.0.2.
