English | [简体中文](README.zh-CN.md)

# S.EE for Metrix.Bar

Shorten links, share text snippets, screenshots, and files, and keep an eye on your [S.EE](https://s.ee) usage and link traffic — right from the menu bar, screen notch, desktop widgets, and your file manager's right-click menu in [Metrix.Bar](https://metrix.bar/).

|                                                                                                                      Overview & Recent                                                                                                                       |                                                                                                                  Top Links & Monthly                                                                                                                   |                                                                                                                     Quick Shorten & QR                                                                                                                     |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/overview-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/overview-light.webp" /><img alt="Overview and recent shares" src="docs/overview-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/top-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/top-light.webp" /><img alt="Top short links and monthly summary" src="docs/top-light.webp" /></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="docs/share-dark.webp" /><source media="(prefers-color-scheme: light)" srcset="docs/share-light.webp" /><img alt="Quick shorten and QR code preview" src="docs/share-light.webp" /></picture> |

## What You Can Do

- **Shorten links and share text in one click**: Open the panel with a URL on your clipboard to auto-fill and shorten it immediately, type any note or snippet to publish a text share, or click the lock button next to the input to switch private file uploads on the fly. Generated links are copied automatically and can be opened as a QR code right inside the panel.
- **Share from anywhere on your desktop**:
  - **File manager right-click**: Select up to 64 files (up to 1 GB per batch) in Finder, File Explorer, GNOME Files, Dolphin, or Thunar and choose **Share via S.EE** to upload in the background with live progress, cancellation, and retry.
  - **Menu bar & drag-and-drop**: Drop files directly onto the menu bar icon or panel, capture a screen region, or right-click the menu bar icon to share your clipboard, pick files, or copy any of your 5 most recent shares.
  - **Screen notch (Plus)**: Drop files, images, links, or text onto the notch to share immediately, track active uploads via the live progress ring, or open the notch to paste clipboard content, capture a screenshot, and copy recent links.
- **Keep an eye on usage and link traffic**: Switch between **Today** and **Month** totals (with links, files, and text breakdown), monitor short link visits and storage capacity with automatic quota warnings, scan your 14-day sharing activity chart, and toggle between **Recent** shares (with image thumbnails) and **Top** links ranked by visits.
- **Copy in the format you need**: Cycle between **URL**, **Markdown**, and **HTML** with one click, drag any item straight out into another app, or right-click a row to copy, preview its QR code, open it in your browser, or permanently delete it from S.EE.
- **Pin desktop widgets**: Add small, medium, or large system widgets on macOS, Windows, or Linux to keep total link visits, daily activity, and storage usage always in view.

## Install & Connect

1. Requires **Metrix.Bar 0.3.4+**. Download [see.bar](dist/see.bar?raw=1) and import it into [Metrix.Bar](https://metrix.bar/).
2. Create an API token in your [S.EE](https://s.ee) dashboard (a dedicated token for this dashboard is recommended).
3. Open the dashboard settings in Metrix.Bar, paste your **API Token**, and optionally set a default short-link domain.

## Tips & Shortcuts

| Shortcut / Action         | What it does                                                            |
| ------------------------- | ----------------------------------------------------------------------- |
| `Cmd/Ctrl + V`            | Upload clipboard images/files or share clipboard URLs and text          |
| `Cmd/Ctrl + O`            | Open the file picker to upload files                                    |
| `Cmd/Ctrl + 1` / `2`      | Switch overview between **Today** and **Month**                         |
| `Cmd/Ctrl + R`            | Refresh stats and recent shares                                         |
| Click the lock button     | Temporarily toggle private uploads for files without changing defaults  |
| Right-click any share row | Copy as URL / Markdown / HTML, show QR code, open in browser, or delete |

## Settings

| Setting                      | Default           | What it controls                                                                         |
| ---------------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| **Language**                 | Follow Metrix.Bar | Follow the app, English, or Simplified Chinese. Restart after changing the app language. |
| **API Token**                | _Required_        | Your S.EE API token (stored securely in your OS Keychain)                                |
| **Short link domain**        | `s.ee`            | Optional default domain for new short links                                              |
| **Copy links after sharing** | On                | Automatically copy generated links to the clipboard                                      |
| **Upload files as private**  | Off               | Upload files as private by default                                                       |

## Privacy & Permissions

- **Your token stays local**: Your API token is stored in your OS Keychain and sent only to `https://s.ee` over HTTPS — never written to local storage.
- **Network access**: Connects only to `https://s.ee`, S.EE's image CDNs (`files.seeusercontent.com`, `i.see.you`, `s2.loli.net`) for thumbnails, and `https://esm.sh` for runtime libraries cached by Metrix.Bar.
- **Optional file manager action**: The **Share via S.EE** right-click action can be enabled or disabled anytime in Metrix.Bar dashboard settings.

## Development

```sh
pnpm install
pnpm check
pnpm test
pnpm build
```

The build writes the importable bundle to `dist/see.bar`.

## License

[Apache-2.0](LICENSE).
