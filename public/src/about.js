export const ABOUT = `<h2>About and limits</h2>
<p><b>For learning only.</b> This is not a medical device. Do not use it to diagnose or treat anyone.</p>
<p><b>Your X-rays are sent to this app’s server to be read.</b> When you open or process an X-ray, its grey picture goes over an encrypted connection to a server run by Vercel in Mumbai, India. The app keeps no copy: the picture is read and dropped. The file name and the patient details stored inside a DICOM file are not sent, but a name printed on the picture itself is. Crop it off first, and only use X-rays you are allowed to share.</p>
<p>CT and MRI scans and photos of printed films are opened inside your browser and are not sent.</p>
<h3>What works</h3>
<ul>
<li><b>Hand and wrist X-rays.</b> The app finds the hand and places all 29 bones by itself. It works best on a straight front view of the whole hand. Check the outlines and drag any bone that is off.</li>
<li><b>Forearm, upper arm, lower leg and thigh X-rays.</b> The app reads the body part, picks the front view and places the bones by itself. On a leg film it starts from the knee or ankle and places the thigh, shin and calf bone together. If they fit only roughly, it says so. The kneecap and foot are not placed. On a hip film only the thigh bone is placed, not the pelvis, and breaks close to the hip joint are marked on the film but not cut in 3D. On a shoulder or upper arm film only the upper arm bone is placed, not the collarbone or shoulder blade, and breaks at the very top of it are marked on the film only. On an elbow film the three bones are placed only if the arm is straight and seen from the front. A bent elbow seen from the side shows standard bones. On 183 films from other sources, not used to train it, it named the right body part on 181. It can still mix up a shin and a forearm when no joint is on the film. If the bones do not fit the film well, the 3D shows standard bones of that part instead, and says so. They are not matched to the film and do not show the break. A picture with several X-rays is split, and each one is read on its own. On close-ups only the part of the bone that is on the film is shown. Check the outlines. If they are off, press Correct something and tap the bone ends.</li>
<li><b>Finding breaks.</b> A trained model looks for breaks on X-rays of the arm, hand, hip, shoulder and leg. On limb films it had never seen, it flagged 126 of 174 broken ones (72%) and wrongly flagged 26 of 611 unbroken ones (4%). On children’s wrists it flagged 98%, and wrongly flagged 14% of unbroken ones. It misses breaks, so no result does not mean the bone is whole. It was compared with marks in public datasets, not checked by a radiologist for this app.</li>
<li><b>Side view.</b> It is shown next to the front view. Shift and tilt towards the palm or the back are not measured until you place four points on it.</li>
<li><b>Two views in one picture.</b> The picture can be split into a front and a side view. The side view gives the tilt and the shift towards the front or back, once you place four points on it.</li>
<li><b>Breaks in 3D.</b> A likely break is cut into the 3D bone, if the bones were placed. The app reads the line of the break from the film and cuts along it. That line is an estimate from one view and can be wrong, above all with several pieces. If no line stands out, the cut is straight across, and the app says so. You can remove it, or trace the break on the film yourself, and the bone is then cut along your line. On a forearm, shin or thigh the app tries to match the loose piece to the film.</li>
<li><b>Colours.</b> Inverted, red and yellow, and even-brightness views can make a thin line easier to see. They do not add information.</li>
<li><b>Photos of printed CT or MRI films.</b> You can straighten the sheet and look through the slices. They cannot be turned into 3D. Ask for the DICOM files instead.</li>
<li><b>CT and MRI.</b> The samples have named parts. Your own CT, MRI or cone beam CT opens as slices and a 3D view. On a CT, the app then finds and names up to 117 bones and organs by itself, on this device.</li>
<li><b>Whole body (Advanced).</b> Injuries from several X-rays and scans are marked on one labelled skeleton, and each opens its own X-ray or scan. It is a standard adult, so distances between injuries are not measured.</li>
</ul>
<h3>What it does not do</h3>
<ul>
<li>It does not look for breaks on the chest, ribs, skull or spine, and it does not find any other disease.</li>
<li>It does not handle X-rays of the chest, skull, spine, foot or teeth. Those need a CT for a true 3D view.</li>
<li>On your own CT, the names come from a computer model and can be wrong, most often the lowest ribs and small vessels. The skull is one part. Hands, forearms, lower legs and feet are not covered. It does not look for breaks or disease. An MRI gets no names.</li>
</ul>
<h3>What one X-ray cannot show</h3>
<ul>
<li><b>Depth.</b> Tilt towards the palm or the back of the hand needs a side view. How the break runs through the bone, front to back, is a guess unless you set it.</li>
<li><b>The patient’s own bone shape.</b> The bones come from one reference adult, fitted in length, width and direction. Children’s growth plates are not shown.</li>
<li><b>Real size.</b> Unless the file is a DICOM with a scale, millimetres are estimated from average adult bones.</li>
<li><b>Left or right.</b> A right hand from behind looks the same as a left hand from the palm. Read the marker on the film.</li>
</ul>
<h3>Codes and healing times</h3>
<p>The AO/OTA code gives the bone and the part of it that is broken. The full type needs a trained reader. Healing times are published ranges, linked next to each answer. They are not a prediction for one patient.</p>
<h3>Sources</h3>
<ul>
<li>Bones, brain regions, heart and teeth: <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html">BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International</a>. Simplified, moved and recoloured for this app.</li>
<li>Body part and joint reader: trained for this app on FracAtlas and <a href="https://doi.org/10.1038/s41597-022-01328-z">GRAZPEDWRI-DX</a>, Nagy et al. 2022 (both CC BY 4.0), NIH chest X-rays (CC0), Kermany et al. chest X-rays (CC BY 4.0) and <a href="models/training-credits.csv">Wikimedia Commons X-rays</a>, <a href="https://data.mendeley.com/datasets/4cr7f2359x">BoneFract</a>, Peoples University of Medical and Health Sciences for Women (CC BY 4.0), CervSpineNet-CSXA-500 neck X-rays (CC BY 4.0) and <a href="models/case-report-credits.csv">case report X-rays</a> collected in MultiCaRe (CC BY), starting from YOLOX-tiny by Megvii and ResNet-18 from timm (both Apache 2.0). It runs with ONNX Runtime by Microsoft (MIT).</li>
<li>X-rays: <a href="https://doi.org/10.6084/m9.figshare.22363012">FracAtlas</a>, Abedeen et al. 2023, CC BY 4.0. Made smaller, and also used with <a href="https://doi.org/10.17632/rscbjbr9sj.2">chest X-rays by Kermany et al. 2018</a>, CC BY 4.0, to train the small body part reader. Also used, with <a href="https://doi.org/10.1038/s41597-022-01328-z">GRAZPEDWRI-DX</a>, Nagy et al. 2022, CC BY 4.0, to train the break finder, which starts from YOLOX-s by Megvii, Apache 2.0. The break lines and measurements were added by eye while building this app and were not checked by a radiologist.</li>
<li>Naming the parts of your own CT: <a href="https://github.com/wasserth/TotalSegmentator">TotalSegmentator</a>, Wasserthal et al., Radiology: Artificial Intelligence 2023, <a href="models/LICENSE-TotalSegmentator.txt">Apache 2.0</a>. Changed to run in a browser.</li>
<li>CT scans and their named parts: <a href="https://doi.org/10.5281/zenodo.10047263">TotalSegmentator dataset v2</a>, Wasserthal et al. 2023, CC BY 4.0. Cropped, made coarser, and turned into 3D surfaces.</li>
<li>Brain MRI: <a href="https://openneuro.org/datasets/ds000001">OpenNeuro ds000001</a>, Schonberg et al. 2012, public domain (CC0). The face was removed by the dataset’s authors.</li>
<li>Software: three.js, MediaPipe, NiiVue, dcm2niix, delaunator and robust-predicates. Their licences are in the code.</li>
</ul>`;
