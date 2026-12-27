# How the AI and the planner work, and how well

Every number here can be measured again with the commands shown. Where we have not tested something, it says so.

## What AI may and may not do

AI reads words, reads pictures and helps rank layouts. It never sets a price, chooses the building order, or says a design is safe. The family confirms everything it reads.

## 1. The stage planner (not AI)

Eight building parts can be grouped into 545,835 staged layouts. Five early choices, such as preparing pipes, raise that to 17,466,720 plans. Rules remove impossible plans first, such as an upstairs room before its slab. The planner then compares the total cost of the rest: building, rework, restarting work for each stage, and rent until the family can move in. When two plans cost the same, the one with more even stages wins.

- It is exact. A unit test checks it against a separate loop that prices every plan for a smaller house.
- For the sample family it gives the result in our proposal: Rs. 84.9 lakhs in three stages, with Rs. 2.8 lakhs of rework.
- To see how much the advice depends on our prices, it changes every price separately, up to 1,000 times, and counts how often the same advice still wins.

The planner is only as good as its prices and rules. The dates of future work are guesses the family makes.

## 2. Reading a story

There are two readers. Both must return the same fixed format, which is checked before anything is shown.

- **Offline reader.** Rules for Sinhala, Tamil and English that run in the browser. Always available.
- **Language model.** Optional. If the answer has the wrong format it is asked once more, then the offline reader takes over.

We wrote 18 test stories with known answers. This is the offline reader's first run on them, before we corrected any mistakes:

| Language | Requirements read correctly | |
|---|---|---|
| English | 38 of 40 | 95.0% |
| Sinhala | 34 of 38 | 89.5% |
| Tamil | 34 of 37 | 91.9% |

We then fixed the mistakes, so all 18 now pass, but that is no longer a fair test. We wrote the stories ourselves, and real families will phrase things in ways we did not think of.

**The language model has not been measured yet.** After adding a key, run `npm run eval:ai -- test --ai`.

## 3. Comparing a layout with real homes

A network with two hidden layers (24 and 12 units) learned to tell real homes from the same homes with their room names mixed up. It trained on ResPlan, which has 16,988 usable homes, and was tested on 1,631 homes it had never seen:

| Test | Network | Simple baseline (logistic regression) |
|---|---|---|
| Prefers the real home when all rooms are mixed | 99.6% | 98.0% |
| Prefers the real home when two rooms are swapped | 94.0% | 88.8% |

Furniture is placed by fixed rules, not by AI: nothing tall stands in front of a window, the TV faces the sofa, and there is a way between all doors. Tests check this on 97 generated houses.

The site tries thousands of arrangements on the family's land, removes the ones that break rules, and uses this score as one part of the ranking. ResPlan homes come from online property listings and may not match Sri Lankan habits, so the score is a hint. It says nothing about safety.

## 4. Reading a picture of a floor plan

A small network of the U-Net type labels every point of the picture as outside, wall, door, window or a type of room. Simple geometry then turns the labels into rectangles. It is 0.7 MB and runs in the browser, so the picture is never uploaded. A test checks that the browser gives the same answer as the training code.

We could not find an open set of labelled photos of Sri Lankan plans. Instead we drew ResPlan homes in many styles, then added furniture, words, tilted cameras, uneven light, blur and wobbly lines.

| On 800 homes it had never seen | Neat drawings | Messy, photo-style drawings |
|---|---|---|
| Rooms found with the right type | 95.7% | 91.4% |
| Whole home with no mistake | 68.5% | 55.5% |
| Points of the picture labelled correctly | 97.9% | 97.6% |

The first two rows leave out verandas, which are thin and often drawn without walls. A room counts as found when the rectangle and the true room share at least half of their combined area. With verandas included, whole homes with no mistake fall to 49.5% and 37.6%. Full results are in `ml/reader/report.json`, and the measurement uses the same code as the website.

What we learned on the way: the first version scored well on drawings like its training set, and then failed on a plan drawn in another style. On varied practice drawings its average overlap was only 59%. We drew far more varied training pictures and trained a second round, which raised that to 84%. The site also finds the house on the page first and then looks again from closer.

Limits:

- The test pictures were drawn by our own program. **We have not measured it on real photos of paper plans, and we expect it to do worse there**, most of all on hand drawings.
- Rooms become rectangles, so an L-shaped room is simplified.
- A picture has no scale. The family gives one real measurement.

This is why the site shows what was found on top of the picture and lets people correct every room before the house is made.

## 5. Prices

Quantities, such as the area of each wall, are measured from the 3D house. Rates come from the Central Province Building Schedule of Rates, 2026 mid-year revision. We add 16% to 26% for overheads and profit, as the schedule allows, and show a higher top value for small jobs. VAT is not included.

For the sample house this gives Rs. 70.8 lakhs with standard finishes, against the 71 lakhs of test prices in our proposal. The two are not independent proof, and a quantity surveyor still needs to review them.

## The assistant

`src/lib/ai/command.ts` turns a typed or spoken sentence in English, Sinhala or Tamil into commands: go to a room, change the time of day, make a room bigger, move or swap rooms, change colours, look for better versions, or answer a question about the plan. It is a set of rules that runs on the device. `tests/unit/command.test.ts` holds more than 60 sentences.

When the rules understand nothing and a language model is set up, the model is asked. It can only answer with the same commands, checked against a fixed format, and commands that name a room the house does not have are dropped. Answers about costs, dates, daylight and privacy always come from the plan itself, never from a language model. Asked whether a design is safe, the assistant always says that a civil engineer must decide.

Speech is turned into text by the browser. Some browsers send the sound to their own service to do that.

## Better versions of a design

`src/lib/house/improve.ts` searches with simulated annealing. It starts from the family's own design, tries tens of thousands of changes in about 2.6 seconds, and keeps the ones with a higher score.

| Score | How it is measured |
|---|---|
| Daylight | Average daylight factor of each room against BS 8206-2 (bedroom 1%, living room 1.5%, kitchen 2%) |
| Breeze | Windows on two sides, or a window and a way through, less for glass that faces the afternoon sun |
| Privacy | Bedroom and bathroom doors seen from the front door, bedroom windows on the road |
| Cost | The same price schedule as the plan |

Rules it never breaks: finished rooms stay, rooms keep at least nine tenths of their size, the house does not spread or move closer to the boundary, the front door faces the road, nobody walks through a room of a later stage, and the cost rises by at most 3%. The scores compare designs. They are simple planning measures and do not replace a professional.
