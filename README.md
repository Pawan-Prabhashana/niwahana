# Niwahana (නිවහන)

**Plan a home in stages, waste less on breaking and rebuilding, and walk through every stage before a brick is laid.**

Many families in Sri Lanka cannot pay for a whole house at once, so they build one part, live in it, and add the rest later. If nobody plans for the next part, finished walls, roofs and floors get broken. Niwahana compares every possible building order for a family's own house, land and savings, and shows what to prepare early and what to leave for later.

Built by TEAM 404, NSBM Green University, for Devthon 4.0.

![The planner, showing a house in stages](docs/images/studio.jpg)

## What it does

| | |
|---|---|
| **Reads your story** | Type or speak in Sinhala, Tamil or English. Niwahana fills in the form and you correct it. |
| **Plans the stages** | Finds the cheapest building order, counting building, rework, restarting work and rent. Runs in the browser. |
| **Suggests layouts** | Draws several houses that fit your land, ranked with a model trained on 16,988 real homes. |
| **Turns a floor plan picture into a house** | A small neural network in your browser finds the walls and rooms. The picture never leaves your device. |
| **2D, 3D and walking** | Edit in 2D, turn the house in 3D, then walk inside: click the floor, use the keys or a thumb pad, or choose a room on the small map. Daylight is worked out for each house, from morning to evening. A slider shows each stage. |
| **What if?** | "My mother is moving in", "we have 10 lakhs less". See the change before you accept it. |
| **Liveable home checklist** | Every stage must work as a home. Risky items become questions for an engineer, plumber or electrician. |
| **Costs with a source** | Quantities come from the 3D house, rates from the Central Province Building Schedule of Rates, 2026 mid-year revision. |
| **Private sharing** | Private links you can switch off, comments from family and builders, and a report to print or save as PDF. |

![Walking inside the house](docs/images/walk.jpg)

## Start it

### With Docker (everything included)

```bash
cp .env.example .env
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up --build
```

Open http://localhost:3000. The database is created on the first start.

### For development

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

This is enough for planning, layouts, 3D, the photo reader and the offline story reader. For accounts, saving and private links, also start the database and create its tables:

```bash
cp .env.example .env
echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> .env
docker compose up -d db
npm run db:migrate
npm run dev
```

### Add a language model (optional)

Without one, stories are read by rules that run in the browser. With one, people can phrase things more freely. Set `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY` in `.env`. Any service with an OpenAI style address works, and `.env.example` has examples for Gemini and for Ollama on your own computer.

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI[Pages in 3 languages] --> Planner[Stage planner<br>Web Worker]
    UI --> Layout[Layout ideas<br>and arrangement model]
    UI --> Reader[Floor plan reader<br>Web Worker]
    UI --> View[2D plan and 3D walk<br>SVG and Three.js] --> Light[Daylight<br>Web Worker]
    UI --> Rules[Offline story reader]
  end
  UI --> API[Next.js API<br>checks and limits]
  API --> DB[(PostgreSQL)]
  API --> LLM[Language model<br>optional]
```

| Folder | What is inside |
|---|---|
| `src/lib/planner` | The stage planner. It knows nothing about houses, only parts, costs and joins. |
| `src/lib/house` | Rooms to walls, doors, windows, roof, quantities, costs, checks and layouts. |
| `src/lib/three` | The 3D scene: bounced light, materials, furniture, garden and lane. See [docs/3D.md](docs/3D.md). |
| `src/lib/ai` | Story and "What if?" reading, with the fixed answer format. |
| `src/lib/ml` | The two neural networks and the small engine that runs them. |
| `src/server`, `src/app/api` | Accounts, plans, sharing, limits and the language model call. |
| `ml` | Code that trained and measured both networks. |
| `tests` | Unit tests and browser tests. |

## Test it

```bash
npm run typecheck
npm test                      # planner, prices, layouts, light, walking, story reader, neural networks
npm run eval:ai -- test       # reading accuracy in each language

# Browser tests, with the site and database running:
npx playwright install chromium
npm run test:e2e
```

GitHub runs all of these on every push. See `.github/workflows/check.yml`.

## How well it works

All methods, results and limits are in [docs/AI.md](docs/AI.md).

| What | Result |
|---|---|
| Planner | Exact. Checked against a separate loop that prices every plan |
| Story reader without AI, first run on 18 new stories | English 95.0%, Sinhala 89.5%, Tamil 91.9% of requirements |
| Floor plan reader, 800 unseen homes, neat drawings | 95.7% of rooms found with the right type |
| Floor plan reader, 800 unseen homes, messy photo-style drawings | 91.4% of rooms found with the right type |
| Layout model, 1,631 unseen homes | Prefers the real home 94.0% of the time when two rooms are swapped |

The floor plan tests use pictures drawn by our own program. We have not measured real photos of paper plans, and expect worse results there.

## What it does not do

- It never says a design is safe. A chartered engineer or architect must check and sign the design.
- Prices are planning estimates from a published government schedule, not quotes. The schedule has no rate for floor tiles or railings, so those two are our own assumptions and are marked in the cost list.
- The rules have not yet been reviewed by an engineer, or the costs by a quantity surveyor.
- The Sinhala and Tamil text should be checked by native speakers before a public launch.
- There is no "forgot password" email yet. That needs an email service. Google sign-in avoids the problem.

## Privacy and security

- Plans are private. Only the owner can open them, unless the owner makes a private link.
- Savings, rent and dates are removed on the server before a plan is shared, unless the owner chooses to include them.
- Private links are random, hidden from search engines and can be switched off.
- We never ask for bank details or national ID numbers.
- Floor plan pictures are read on the visitor's own device.
- With a language model switched on, the words of the story go to that provider. If someone uses the microphone button, their browser's own speech service turns the voice into text.
- Pages run only our own scripts, changes from other websites are refused, and the AI and comments have request limits.

## Put it online

See [docs/DEPLOY.md](docs/DEPLOY.md) for Vercel with a hosted PostgreSQL database, or any server with Docker.

## Data and credits

- **ResPlan**, Abouagour and Garyfallidis, 2025. 17,000 residential floor plans, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Both networks were trained on it. The data itself is not in this repository. [github.com/m-agour/ResPlan](https://github.com/m-agour/ResPlan)
- **Building Schedule of Rates**, Central Province Engineering Department, 2026 mid-year revision.
- **Planning and Development Regulations 2021**, Urban Development Authority, Gazette Extraordinary 2235/54.
- 3D materials and models from **Poly Haven** (CC0), trees from **ez-tree** by Daniel Greenheck (MIT). The full list is in [docs/3D.md](docs/3D.md).
- Fonts: Bricolage Grotesque, Hanken Grotesk, Noto Sans Sinhala and Noto Sans Tamil, SIL Open Font License.
- Icons: Lucide, ISC License.
