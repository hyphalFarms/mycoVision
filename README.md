# mycoVision

**Computer vision** · Hyphal Farms · Dylan Todd

Two photographs can look dramatically different after a small shift in lighting. Before using that difference to estimate growth, it helps to see exactly which pixels the software counted.

**How much visible area changed, and how sensitive is the estimate to the segmentation threshold?**

## First measurement

Start with an image and a defined region of interest. Mark the visible foreground, display the mask over the original and let the viewer adjust the threshold.

| Output | Purpose |
| --- | --- |
| Original and overlay | Spot shadows, edges and background counted by mistake |
| Binary mask | Reproduce the measurement pixel by pixel |
| CSV row | Preserve image ID, region, threshold, foreground count and coverage |

Use a test image with known geometry to verify the count. Report area in pixels unless a reliable scale is available. A projected area measurement cannot establish biomass, species identity or tissue health.

## Next question

With aligned frames, which apparent changes survive reasonable variations in threshold and lighting? Later work can follow the advancing boundary, trace branches and compare the resulting graphs with simulation outputs.

## Project status

Design stage. This README defines the first milestone. No implementation or results have been released here yet.

## References

- [Fricker, Aguilar-Trigueros and Boddy · Time-series images and processed network data](https://zenodo.org/records/14931953)
- [scikit-image · Skeletonization for later network analysis](https://scikit-image.org/docs/stable/auto_examples/edges/plot_skeleton.html)
