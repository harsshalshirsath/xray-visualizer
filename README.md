# X-ray Visualizer

Turn a hand or wrist X-ray into a named 3D view of the bones and the break, and explore CT and MRI scans in 3D. X-rays are read by trained models on the app's own server, which keeps no copy. CT and MRI scans stay in the browser.

**For learning only. Not a medical device.**

![The app showing a broken wrist](docs/screen.jpg)

## Run it

```bash
npm install
npm start
```

Then open http://localhost:8765. It needs Node.js 22.

## What it does

**X-ray tab**

- *Basic:* open an X-ray and see the bones in 3D, each with its name. Likely breaks are marked on the film and cut into the 3D bone along the break line read from the film. **Mesh** shows the triangles of the bones. You can also trace a break yourself.
- *Advanced:* move, tilt and gap the loose piece in millimetres and degrees, measure tilt on a side view, adjust any bone, isolate or spread bones, change brightness and contrast, see healing time by age, region, activity and other risks, and save the case.
- *Settings* holds every view, picture and healing-time setting in one panel. *Reset view* goes back to the start.
- Colour views of the film: inverted, red and yellow, even brightness.
- Four real fracture X-rays are included: two wrists, a thumb and a shin.

**Whole body tab (Advanced)**

- One labelled skeleton for a patient with several injuries: 205 bones, 28 teeth and the main organs.
- Every break traced in the X-ray tab can be added. It is drawn on the right bone, at the same place and angle, and opens its own X-ray and 3D break.
- Mark any other injury by clicking a bone, pin a CT or MRI to its body part, add notes, and save the whole body to a file.
- The skeleton is a standard adult. Scans of different body parts carry no shared position, so distances between injuries are not measured.

**3D body page (`/anatomy/`)**

- A skeleton, heart, brain and organs to turn, with a child, adult and elderly version, and what affects each and why.
- The child runs from birth to 18: growth plates, growth centres, wrist bones, kneecap, teeth and the soft spot appear and close at rounded published ages. The shapes are one adult's, resized and cut, so they are an illustration.
- Names stand beside the model with a line to each part, and smaller parts get names as you zoom in (`names.js`). Choosing a part shows what it is, what it connects to and how it breaks or changes, with sources (`parts.js`).
- A glass lens can be dragged over the model (`lens.js`). Over bones it shows an X-ray look drawn from the 3D shapes, not a film. Over the heart and brain it takes away the outer wall.
- “Watch a child grow” plays birth to 18, and “How old is this hand?” is a guessing game with eight drawn hands.
- The texts, ages and sources are in `public/anatomy/ages.js`. The 3D is in `body3d.js`.
- `window.anatomy` moves the page from code: `show({ model, group, age })`, `topic(title)`, `highlight(name)`, `view(side)`, `turn(degrees)`, `zoom(times)`, `inside(on)`, `clear()`, `state()`, `topics()`, `parts()`. `anatomy.place` is the same page as a place for the talking guide, which opens from *Ask the guide*. An `anatomy-ready` event fires when the first model is shown.

**CT and MRI tab**

- Real scans with named parts: chest after an accident, heart and vessels, whole spine, head and neck. Also a brain MRI.
- Reference anatomy: 85 brain parts, 52 heart parts, 28 teeth with FDI numbers.
- Open your own DICOM or NIfTI scan as slices and a 3D view.

**The talking guide**

- *Ask the guide* opens a chat beside the 3D view. Type, or press the microphone and talk. It answers aloud (Sound on or off).
- Commands such as "turn it left", "show the ulna", "only the scaphoid", "show me the break" or "open the heart" are understood on the device, without AI.
- Questions go to a language model, with the facts on the page as text. X-rays and scans are never sent. Without the model, the guide answers from the app's own facts.
- It does not look for breaks, and it does not advise on a visitor's own injury.
- Only the admin can teach it. Sign in on `/teach/`; the guide then shows *Correct this* under an answer, and *Reading is right* or *Reading is wrong* on an X-ray that was read. Visitors can only ask, and the server refuses anything else. Corrected answers become part of the guide's instructions. X-ray readings are downloaded on `/teach/` for a later training round: they hold a verdict (`right`, `missed`, `false`, `place`, `bones`), the marks, the break lines and a fingerprint of the file, not the picture, so the owner needs the same film.

To switch on the AI and the corrections, set these in Vercel (Settings, Environment Variables) and deploy again:

| Name | Value |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | From the Workers AI page of a free Cloudflare account |
| `CLOUDFLARE_API_TOKEN` | A token with the permissions Workers AI Read, Workers AI Edit and D1 Edit |
| `OWNER_KEY` | A password of your own for `/teach/`, 4 characters or more; longer is safer. After 20 wrong tries in a day, sign-in is locked for up to a day |

New values only count after the next deployment. `/api/guide?want=status` then shows whether the AI and the corrections are on.

The model is Gemma 4 26B (`GUIDE_MODEL` changes it). The free plan gives 10,000 "neurons" a day and stops there, it does not charge.

A new 3D section joins the guide with `window.xv.guide.add(place)`. The functions of a place are listed at the top of `public/src/guide-places.js`. Mark its 3D box with `data-guide-view`. A page without the X-ray app loads `src/guide-alone.js`, which says what the page needs.

## What works, and what does not yet

| | Status |
|---|---|
| Front view of a hand and wrist | All 29 bones are placed automatically. Always check the outlines |
| Forearm, upper arm, lower leg, thigh X-ray | Body part, front view and bones are found automatically. On a shoulder film the upper arm bone is placed, and the shoulder blade and collarbone if they fit (12 of 27 test films). On a hip film the thigh bone is placed, and the pelvis if it fits (14 of 33). Neither is shown on a dislocated shoulder or a poor match. An elbow is placed if it is straight and seen from the front, or bent and seen from the side (60 of 97 test films, but only 11 of 58 cut down to a close-up). On a leg the thigh, shin and calf bone are placed together from the knee or ankle. On a front view of the knee the kneecap is shown where it normally sits, not matched to the film. It is left out on side views, where the leg bones are still drawn as seen from the front. Body part right on 2,017 of 2,126 films kept out of training (95%, partly used to choose the model), on 36 of 41 broken upper arms and on 33 of 39 broken forearms and elbows. If one picture holds two views and one of them is not clear, the body part of the whole picture is used for it. If the bones do not fit the film well, standard bones of that part are shown and labelled as not matched. A picture with several X-rays is split and each one is read on its own. Tap the bone ends to correct |
| Finding a break by itself | A trained model marks likely and possible breaks on limb X-rays. On FracAtlas films kept out of training it found 74% of 136 single breaks and wrongly marked 4% of 611 unbroken films. On children's wrists (GRAZPEDWRI-DX) it found 95% of 160 single breaks and wrongly marked 12% of 300 unbroken films. On unbroken films from a source it never saw (OrthoFrac-XR) it was wrong on 18% of 576. Hip and pelvis breaks are mostly missed (3 of 22 films found), and foot breaks often. Unbroken elbows (47 of 115) and children's fingertips (61 of 94) are often marked. A mark is likely from 0.4 and possible from 0.15. It misses breaks. It is not run on the chest, skull or spine |
| Naming the broken bone | A second trained model names the bone at each mark: right on 218 of 258 hospital breaks kept out of training, counted with an earlier body part reader. It mixes up radius and ulna, and tibia and fibula. If it is not sure, two names are shown |
| Finger and toe close-ups | The body part is read right on 275 of 288 finger and 91 of 99 toe close-ups kept out of training. The break finder marks 25 of 73 unbroken ones. The bones are usually not matched in 3D |
| Several breaks and shattered bones | Each likely break in a bone is cut. On long bones a third model hints that a break may be shattered: 35 of the 50 it flagged were, and it found 35 of 88, on 197 breaks from places it never saw, judged by eye. The user decides. The loose pieces are an illustration, not read from the film |
| Forearm with moved pieces | Each piece is placed on its own. On most such films no safe match is found, and standard bones are shown and labelled |
| Thigh bone slid past itself | The knee end and the shaft are each placed on the film. Worked on the one such film tried. It moved nothing on 12 other leg films, but only 2 of those got as far as this step |
| Broken collarbone | On a shoulder film with one likely break in it, the inner and outer piece are each placed, and the size is estimated. Worked on the one film tried, so expect misses. Small splinters are not shown |
| Thigh bone in three pieces | Each piece is found on the film and placed in 3D. Worked on the one such film tried, and was not triggered wrongly on 449 other X-rays |
| Any scan | One upload button. DICOM, NIfTI, PDF and pictures open in the view they need |
| Two views in one picture | Can be split into front and side view |
| Photos or PDFs of printed CT or MRI films | Slices can be viewed. No 3D, because the sheet does not hold the full scan |
| Foot X-ray | The 26 bones are placed on most films from above and about half of the side views. Otherwise standard bones are shown |
| X-ray of the chest, skull, spine, teeth | Not supported |
| Your own CT, MRI or cone beam CT | Opens in 2D and 3D. On a CT, up to 117 bones and organs are found and named in the browser. An MRI gets no names |
| Finding disease or injury on any scan | Not supported |

One X-ray is a flat shadow. It cannot show depth, tilt towards the palm or back of the hand, the patient's exact bone shape, or true size. The app says which numbers come from the film and which are assumed. The bones are one reference adult, fitted to the film.

## What a real product still needs

1. A break finder that misses fewer breaks, tested on films from several hospitals.
2. A radiologist or orthopaedic surgeon to check the samples, the bone fit and the wording.
3. A measured error for the bone placement, on many films from different hospitals, ages and hand positions.
4. Child bones with growth plates, and more body parts.
5. Naming parts in a user's own MRI, and hands, forearms, lower legs and feet on CT.
6. Privacy, consent and medical device rules for the country it is used in, before any use on patients.

## Folders

- `public/` the pages, plain HTML, CSS and JavaScript. `public/index.html` is the app, served at `/app`. `/` leads to the front page. `public/about/` is the front page at `/about/`; its counts must match `public/src/about.js`
- `api/` and `server/` the X-ray reader and its models. To swap a model, replace the file in `server/models/`. `BREAK_MIN` sets the lowest confidence that is reported (0.15)
- `tools/` Python scripts that built the 3D parts from the open data

Sources and licences are in [ATTRIBUTION.md](ATTRIBUTION.md).

## Publish a change

Commit and push `main`. Vercel puts it online by itself, on the free Hobby plan. Other branches get their own preview link.
