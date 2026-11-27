# S.EE Design

Track S.EE usage and link visits in a compact flyout panel, and share URLs, text snippets, screenshots, or files from the panel, menu bar, screen notch, or file manager right-click menu.

- **Stats & history**: Present a single-row 3-metric overview (Today / Month shares, link visits, storage; surfacing quota alerts only at ≥ 75%) backed by `/usage`, `/links`, `/texts`, and `/files`, paired with a compact 76px 14-day sharing bar chart in S.EE's official emerald palette (`#047857` light / `#34d399` dark) and a unified **Recent / Top** tabbed list with cached image thumbnails, URL/Markdown/HTML copy cycling, QR preview, drag-out links, and confirmed remote deletion.
- **Quick sharing**: Auto-prefill valid clipboard URLs on panel expand (skipping own S.EE links). Submit a single URL to shorten or any text to publish a text snippet from one minimal input bar with an inline private-upload lock toggle and automatic copy on completion.
- **Right-click & notch sharing**: Support `<file-actions>` ("Share via S.EE") in Finder / File Explorer / Linux file managers, tray icon file drops, tray right-click menu (clipboard share, file picker, recent links), and notch drops for files, images, links, and text. Stream files larger than 4 MiB in 1 MiB chunks over TUS with integer `is_private`, cancellation, and retry.
- **Session isolation**: The API token is stored as a secret input. Changing it clears previous account state, aborts in-flight refreshes/uploads, and ignores late responses.
