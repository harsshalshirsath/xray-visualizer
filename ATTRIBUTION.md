# Sources and licences

| What | Where in the repo | Source | Licence | Changes made |
|---|---|---|---|---|
| Bones, brain regions, heart, teeth | `public/bones`, `public/scans/brain.*`, `heart.*`, `teeth.*` | BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International ([licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html)) | CC BY 4.0 | Simplified, moved, recoloured, some parts renamed or joined |
| Whole skeleton and organs | `public/body` | BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International, through the simplified copy in [human-atlas](https://github.com/ashemag/human-atlas) | CC BY 4.0 | Turned, renamed, organs joined into one outer surface each |
| X-rays | `public/samples` | Abedeen et al. 2023, FracAtlas ([data](https://doi.org/10.6084/m9.figshare.22363012), [paper](https://www.nature.com/articles/s41597-023-02432-4)) | CC BY 4.0 | Made smaller. Break lines, bone positions and measurements added by eye while building this app, not by a radiologist |
| Small body part reader | `public/models/part.*` | Trained on FracAtlas (above) and Kermany et al. 2018, chest X-rays ([data](https://doi.org/10.17632/rscbjbr9sj.2)) | CC BY 4.0 | A small network trained for this app. No images are included |
| Body part and joint reader | `public/models/scout.onnx` | Trained on FracAtlas (above), GRAZPEDWRI-DX, Nagy et al. 2022 ([paper](https://doi.org/10.1038/s41597-022-01328-z)), NIH chest X-rays, Kermany et al. 2018 and Wikimedia Commons X-rays ([list](public/models/training-credits.csv)). Starts from YOLOX-tiny, Megvii | CC BY 4.0; NIH CC0; Wikimedia as listed; YOLOX Apache 2.0 | Trained for this app. Joint positions were marked by eye, not by a radiologist. No images are included |
| CT scans and part labels | `public/scans/chest*`, `heart-ct*`, `spine*`, `head*` | Wasserthal et al. 2023, TotalSegmentator dataset v2 small subset ([data](https://doi.org/10.5281/zenodo.10047263)). Subjects s0511, s1042, s1369 | CC BY 4.0 | Cropped, resampled to 2 mm, rounded, turned into 3D surfaces |
| CT part finder | `public/models/ct_names.onnx`, `ct_labels.json` | TotalSegmentator, Wasserthal et al., Radiology: Artificial Intelligence 2023 ([code](https://github.com/wasserth/TotalSegmentator)) | Apache 2.0 ([licence](public/models/LICENSE-TotalSegmentator.txt)) | Converted to ONNX, label choice moved into the model, half precision weights |
| Brain MRI | `public/scans/brain-mri.nii.gz` | Schonberg et al. 2012, [OpenNeuro ds000001](https://openneuro.org/datasets/ds000001), subject 01. Face already removed by the authors | Public domain (CC0) | Resampled to 1.2 mm |

Software in `public/vendor`, each with its licence file: three.js (MIT), MediaPipe Tasks Vision and its hand model (Apache 2.0), NiiVue (BSD 2-Clause, and the MIT-licensed packages bundled in it), dcm2niix (BSD), ONNX Runtime Web (MIT), delaunator (ISC), robust-predicates (Unlicense).

Healing times and fracture codes are quoted as facts with a link to each source inside the app. The AO/OTA classification itself is not reproduced.
