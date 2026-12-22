# mycoVision

Measure visible fungal growth from images and inspect the mask behind each area estimate.

**Hyphal Farms · Dylan Todd · Computer vision**

## Run locally

Extract the ZIP, keep the folder together and open **`index.html`** in a recent desktop browser. No install, local server, account, or other Hyphal Tech project is required. The app starts with a synthetic filament drawing. Choose **rectangle.png** in the image menu for an exact check.

1. **Open image** or drop a single PNG or JPEG. A new image starts with the entire frame selected and **Brighter ≥ 128**.
2. Drag across any of the three views in either direction. For exact bounds, enter **X origin**, **Y origin**, **Width** and **Height**, then press Enter or leave each field. **Reset** restores the full frame and keeps the current threshold and polarity.
3. Choose **Brighter** or **Darker**. Move the threshold slider or enter a value from 0 through 255. White in the mask and mint in the overlay mark the same counted pixels. Hover to check intensity and classification at corresponding coordinates. Enlarge any panel and choose **View 1:1** for native pixel inspection.
4. Check the overlay for shadows, reflections or background that slipped into the mask. Compare the nearby thresholds below the controls. Save **Mask PNG** and **Save CSV** before changing settings. Keep the original alongside both files.

Images are decoded in this tab. There are no uploads, analytics, remote assets or saved sessions. The image menu keeps the last opened file available until you replace it or reload. The CSV contains its filename. Use distinct filenames when comparing images.

## Reproduce one measurement

Choose the built-in **rectangle.png**. Set the origin to **(16, 12)** and both dimensions to **48 px**. Keep **Brighter ≥ 128**.

| Synthetic original | Binary mask | Overlay |
| :---: | :---: | :---: |
| ![Centered light rectangle on a dark field](samples/rectangle.png) | ![White pixels in the selected overlap](examples/rectangle_brighter_128_16_12_64_60_mask.png) | ![The same overlap tinted mint](examples/rectangle_overlay.png) |

The 48 × 48 region contains **2,304 valid pixels**. It overlaps the bright rectangle by 32 columns and 36 rows. That gives **1,152 foreground pixels** and **50.00% coverage**. Compare the [actual CSV export](examples/rectangle_brighter_128_16_12_64_60.csv) and [full-size PNG mask](examples/rectangle_brighter_128_16_12_64_60_mask.png). The overlay above is a copy of the rendered pixels. The selection border and cursor are separate display aids.

The [128 × 96 test PNG](samples/rectangle.png) has gray level 32 everywhere except a 64 × 48 block of level 224 at `[32,96) × [24,72)`. Every pixel is opaque. The menu builds the same pattern from [samples.js](samples.js), which also generates the filament drawing. Both are synthetic.

| Rectangle check | Region | Rule | Foreground | Valid | Coverage |
| --- | --- | --- | ---: | ---: | ---: |
| Known area | Full | ≥ 128 | 3,072 | 12,288 | 25.00% |
| Include equal values | Full | ≥ 224 | 3,072 | 12,288 | 25.00% |
| Empty foreground | Full | ≥ 225 | 0 | 12,288 | 0.00% |
| Inverted polarity | Full | < 128 | 9,216 | 12,288 | 75.00% |
| Cropped overlap | (16,12), 48 × 48 | ≥ 128 | 1,152 | 2,304 | 50.00% |

## How the count works

- **Pixels.** The browser decodes a single frame to 8-bit RGBA with its normal orientation and color handling. Counts use those decoded pixels at full resolution. Preview size, window size, zoom, and the overlay have no effect on the analysis.
- **Region.** The origin is the top-left pixel. X increases rightward and Y downward. Bounds include the left and top edges and exclude the right and bottom edges. Drag endpoints round to the nearest pixel edge and clip to the image. Zero-area drags keep the previous region. Numeric edits round to integers and clamp to the available space.
- **Validity.** Count only pixels inside the region with alpha exactly 255. Transparent and partially transparent pixels are excluded from both counts. A fully transparent region gives zero valid pixels and **N/A** coverage. An opaque region with no matches gives **0%**.
- **Intensity.** For decoded color values, compute `I = round((2126R + 7152G + 722B) / 10000)`. This is a weighted brightness score on the stored channel values. **Brighter** counts `I ≥ T` and **Darker** counts `I < T`, so every valid pixel falls into exactly one side.
- **Coverage.** Divide foreground pixels by valid region pixels and multiply by 100. The display rounds to two decimal places. The CSV retains six decimals and both exact counts.
- **Mask.** The PNG is an opaque, two-color image with the full source dimensions. White pixels are counted. Everything else is black, including the exterior and excluded pixels. Use the original alpha and CSV bounds to recover the denominator. The overlay mixes 64% mint with 36% original color only at white mask pixels.

### How much does the threshold matter?

Raising the threshold can only decrease or preserve the brighter count. It can only increase or preserve the darker count. The histogram uses a square-root height scale so small groups remain visible. Green bins contribute to the count. **Threshold check** recomputes coverage at `T − 10` and `T + 10`, clipped to 0–255, with the same region and polarity.

For the full synthetic filament sample in Chromium, raising the brighter cutoff from **118** to **128** to **138** moved coverage from **27.78%** to **26.40%** to **25.01%**. The source stayed identical. If a small adjustment changes the conclusion, report that sensitivity and inspect the boundary before interpreting differences as growth.

## CSV fields

| Columns | Meaning |
| --- | --- |
| `image_id`, `source` | Filename including extension and input path type (`local` or `synthetic`). Opening the bundled PNG through the file picker records `local`. |
| `image_width_px`, `image_height_px` | Full decoded dimensions in pixels. |
| `x0_px`, `y0_px`, `x1_px`, `y1_px` | Start and exclusive end coordinates. Width is `x1 − x0` and height is `y1 − y0`. |
| `polarity`, `threshold` | `brighter` or `darker` and the integer cutoff. |
| `valid_px`, `foreground_px`, `coverage_pct` | Two counts and a percentage from 0 to 100. The percentage is blank for zero valid pixels. |
| `image_id_prefixed` | A value of 1 means a single leading apostrophe was added to the quoted name to prevent spreadsheet formula interpretation. Remove that added character to recover the identifier. |
| `intensity_rule`, `validity_rule` | `rgb709_round_v1` and `alpha_255` identify the rules above. |

## Checks for contributors

Use Node.js 20 or newer for the dependency-free measurement tests. Run from this folder.

```sh
node --test tests/measure.test.cjs
```

The optional browser suite uses Playwright and Chromium. With both already installed, run `node tests/browser.cjs`. Otherwise, these development-only commands install the test tools and run the suite.

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
node tests/browser.cjs
```

Set `CHROMIUM_PATH` to point to an existing Chromium executable if needed. The suite opens the app directly from disk, loads PNG and JPEG fixtures, tests region selection and reset, checks the keyboard and hover behavior, and compares the cropped CSV before and after a 1,440 to 375 pixel viewport change. It decodes the downloaded PNG and checks every channel against the expected geometry and the on-screen mask. It also checks transparency, a rejected file, 1:1 inspection and unexpected HTTP(S) requests.

## Scope and next question

This first milestone measures **projected pixel area**. There is no physical scale calibration. The area cannot establish biomass, species identity or tissue health. Lighting, JPEG artifacts, color management and overlapping foreground and background intensities can change segmentation. The app accepts up to 16,777,216 decoded pixels and 8,192 pixels per side. Device memory can impose lower limits. Oversized inputs are rejected without rescaling.

Verification used synthetic fixtures in Node.js and Chromium. Real photographs and other browser engines remain unverified. Classification and time-lapse analysis are deferred.

For later work, the [Zenodo Fungal Network Grazer Analysis dataset](https://zenodo.org/records/14931953) provides context for asking which changes persist across aligned frames under different lighting and thresholds. No archive data was downloaded or used here. The [scikit-image skeletonization example](https://scikit-image.org/docs/stable/auto_examples/edges/plot_skeleton.html) is a separate reference for future network tracing. Thinning a mask would change its area, so this measurement counts the original thresholded pixels.
