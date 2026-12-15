# APEX Riviera

**[Download APEX Riviera 4.6.0 for Windows x64](https://github.com/Joshbomb75/apex-riviera/releases/download/v4.6.0/Apex-Riviera-4.6.0-Windows-x64.zip)** · [Latest release](https://github.com/Joshbomb75/apex-riviera/releases/latest) · [4.6 release notes](https://github.com/Joshbomb75/apex-riviera/releases/tag/v4.6.0)

Race through the streets of Port Azur, spread your wings over a glacier, dock with an orbital station and dive beneath Arctic ice. All seven circuits run offline.

1. Download **`Apex-Riviera-4.6.0-Windows-x64.zip`** above. GitHub’s **Code → Download ZIP** contains only the source files.
2. In File Explorer, right-click the ZIP and choose **Extract All**. Use a fresh folder and keep the files together.
3. Open **Apex Riviera.exe** in that folder. No installation is needed.

The Windows build is **unsigned**, so Windows may show a publisher warning. Only run a copy you trust.

<details>
<summary>Verify your download with SHA-256</summary>

Open PowerShell in the download folder and run this command.

```powershell
Get-FileHash -Algorithm SHA256 .\Apex-Riviera-4.6.0-Windows-x64.zip
```

The hash should match the [published checksum](https://github.com/Joshbomb75/apex-riviera/releases/download/v4.6.0/Apex-Riviera-4.6.0-Windows-x64.zip.sha256), ignoring letter case.

```text
7cfb8c45de4585debd3c74ad47b28e199d1d962316140ef58e14fef4531d303f
```

</details>

![An orange race car passes the Port Azur lighthouse and Ferris wheel at golden hour](media/venues/azur-golden.jpg)

## Your first race

Choose **Race → Start** with **Enter** or **A**. On a new save, you start seventh at Port Azur. Hold **W** or **RT** as the five lights come on. The race begins at lights out.

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate / brake | W / S | RT / LT |
| Steer | A / D | Left stick |
| Change camera | C | Y |
| Recover | R | X |
| Pause | Esc | Menu |

To try another circuit, open **Race**, press **Up** to browse, then **Enter** or **A** to choose. **Series** includes a seven-round World Tour. See [all controls and steering wheel setup](PLAY.txt).

## Feedback

[Report an issue](https://github.com/Joshbomb75/apex-riviera/issues/new) with your game version, circuit, controls and steps to reproduce. For frame drops, include your GPU, resolution, graphics preset and a CSV from **Settings → Graphics → Performance test → Export CSV**.

## Source build

[Build, test and package](docs/development.md) · [Cloud setup](CLOUD.md) · [Roadmap](ROADMAP.md) · [Release archive](docs/archive.md) · [3.7 gallery and soundtrack](PLAYTEST.md#37-in-motion)
