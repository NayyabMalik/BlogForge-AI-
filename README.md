# BlogForge AI ✍️

![BlogForge AI](blogForgeAI.png)

> An agentic pipeline that researches the web, plans, writes sections in parallel, and finalises your blog — all in one automated flow.

[![Python](https://img.shields.io/badge/Python-3.10+-8b5cf6?style=flat-square&logo=python&logoColor=white)](https://python.org)
[![Flask](https://img.shields.io/badge/Flask-3.x-3b82f6?style=flat-square&logo=flask&logoColor=white)](https://flask.palletsprojects.com)
[![LangChain](https://img.shields.io/badge/LangChain-0.3+-10b981?style=flat-square)](https://langchain.com)
[![OpenRouter](https://img.shields.io/badge/OpenRouter-API-f59e0b?style=flat-square)](https://openrouter.ai)
[![License](https://img.shields.io/badge/License-MIT-ec4899?style=flat-square)](LICENSE)

---

## 🚀 What It Does

BlogForge AI is a **6-node agentic pipeline** that takes a topic and autonomously produces a full, structured technical blog post. No manual prompting — just give it a topic and watch the pipeline run.

```
Router → Research → Planner → Workers (parallel) → Merge → Finalise
```

Each node is a dedicated LLM call with a specific role:

| # | Node | Role |
|---|------|------|
| 1 | **Router** | Analyses the topic and decides whether web research is needed |
| 2 | **Research** | Runs Tavily searches, synthesises evidence from live web sources |
| 3 | **Planner** | Produces a structured 5-section blog plan with goals and bullet points |
| 4 | **Workers** | Writes all 5 sections **in parallel** — one LLM call per section |
| 5 | **Merge** | Joins sections into a single clean Markdown document |
| 6 | **Finalise** | Saves the final `.md` file to disk |

---

## 🎬 Live Demo

The pipeline visualiser updates in real-time as each node runs:

- 🧭 **Router** decides: `closed`, `hybrid`, or `open_book` mode
- 🔍 **Research** fires parallel Tavily queries and shows collected sources
- 🗂️ **Planner** reveals the full blog structure before writing starts
- ⚡ **Workers** fan out — watch all 5 section dots light up simultaneously
- 🔗 **Merge** assembles the final document
- ✅ **Finalise** saves and shows word count + elapsed time

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Python · Flask · Flask-CORS |
| LLM Orchestration | LangChain · LangGraph pattern |
| LLM Provider | OpenRouter (any model — default: `gpt-4o-mini`) |
| Web Research | Tavily Search API |
| Frontend | Vanilla JS · HTML5 · CSS3 |
| Fonts | Syne · DM Mono (Google Fonts) |

---

## ⚙️ Setup

### 1. Clone the repo

```bash
git clone https://github.com/NayyabMalik/BlogForge-AI-.git
cd BlogForge-AI-
```

### 2. Install dependencies

```bash
pip install flask flask-cors langchain langchain-openai langchain-tavily python-dotenv
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
# Required — your OpenRouter API key
OPENAI_API_KEY=sk-or-v1-...

# OpenRouter base URL (do not change)
OPENAI_BASE_URL=https://openrouter.ai/api/v1

# Model to use (any OpenRouter model ID)
LLM_MODEL=openai/gpt-4o-mini

# Optional — Tavily for web research
TAVILY_API_KEY=tvly-...
```

> **Get your keys:**
> - OpenRouter → [openrouter.ai/keys](https://openrouter.ai/keys)
> - Tavily → [app.tavily.com](https://app.tavily.com) *(optional — pipeline runs in closed-book mode without it)*

### 4. Run the server

```bash
python app.py
```

Open **[http://localhost:5000](http://localhost:5000)** in your browser.

---

## 📂 Project Structure

```
BlogForge-AI-/
├── app.py              # Flask backend — all 6 pipeline API endpoints
├── index.html          # Single-page frontend with pipeline visualiser
├── app.js              # Pipeline orchestration logic (client-side)
├── style.css           # Full dark-mode stylesheet
├── blogForgeAI.png     # Repo banner
├── .env                # Your API keys (not committed)
├── .gitignore
└── README.md
```

---

## 🔌 API Endpoints

All endpoints accept `POST` with `Content-Type: application/json`.

| Endpoint | Purpose | Key inputs |
|----------|---------|-----------|
| `POST /api/router` | Decides research mode and queries | `topic`, `mode_override` |
| `POST /api/research` | Runs Tavily search + synthesis | `queries` |
| `POST /api/orchestrate` | Generates 5-section blog plan | `topic`, `mode`, `evidence` |
| `POST /api/write_section` | Writes one section | `task`, `plan`, `evidence` |
| `POST /api/merge` | Joins sections into Markdown | `blog_title`, `section_results` |
| `POST /api/finalise` | Saves `.md` file to disk | `merged_md`, `blog_title` |

---

## 💡 Usage Tips

- **Research Mode** — leave on `Auto` to let the router decide; force `Open Book` for news-heavy topics
- **Blog Type** — `Auto-detect` works well; set manually for tutorials or system design posts
- The LLM autonomously decides which sections need **code snippets** and **citations** based on the topic
- Generated `.md` files are saved to the project root — use the **Download** button to grab them directly

---

## 🌐 Supported Models

Any model available on OpenRouter works. Recommended:

| Model | Best for |
|-------|---------|
| `openai/gpt-4o-mini` | Fast, cost-effective (default) |
| `openai/gpt-4o` | Higher quality, longer outputs |
| `anthropic/claude-sonnet-4-5` | Strong reasoning + code |
| `google/gemini-2.0-flash-001` | Speed + research tasks |

Change the model in `.env`:
```env
LLM_MODEL=anthropic/claude-sonnet-4-5
```

---

## 🤝 Contributing

Pull requests are welcome! For major changes, please open an issue first.

1. Fork the repo
2. Create your branch: `git checkout -b feature/your-feature`
3. Commit: `git commit -m 'Add your feature'`
4. Push: `git push origin feature/your-feature`
5. Open a pull request

---

## 📄 License

MIT © [Nayyab Malik](https://github.com/NayyabMalik)

---

<div align="center">
  <sub>Built with ❤️ by <strong>Nayyab Malik</strong> · Powered by LangChain · OpenAI · Tavily</sub>
</div>
