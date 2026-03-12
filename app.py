"""
BlogForge AI — app.py  (v2 — clean, no image generation)
Author : Nayyab Malik

Pipeline Nodes
--------------
POST /api/router              — decides research mode & queries
POST /api/research            — Tavily search + evidence synthesis
POST /api/orchestrate         — builds structured blog plan
POST /api/write_section       — writes one section (worker node)
POST /api/merge               — merges sections into one markdown
POST /api/finalise            — saves .md file
GET  /                        — serves index.html
"""

from __future__ import annotations

import json
import os
import re
import traceback
from pathlib import Path
from typing import List

from dotenv import load_dotenv
load_dotenv()

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from pydantic import BaseModel, Field

try:
    from langchain_tavily import TavilySearch as _TavilyTool
    _TAVILY_NEW = True
    TAVILY_AVAILABLE = True
except ImportError:
    try:
        from langchain_community.tools.tavily_search import TavilySearchResults as _TavilyTool
        _TAVILY_NEW = False
        TAVILY_AVAILABLE = True
    except ImportError:
        TAVILY_AVAILABLE = False

# ── Flask setup ────────────────────────────────────────────────────────────
BASE_DIR = Path(__file__).parent

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")

# ── CORS ───────────────────────────────────────────────────────────────────
CORS(app, resources={r"/*": {"origins": "*"}},
     allow_headers=["Content-Type", "Authorization"],
     methods=["GET", "POST", "OPTIONS"])

@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"]  = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type,Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    return response

# ── Keys & models ──────────────────────────────────────────────────────────
_OPENROUTER_KEY = os.getenv("OPENAI_API_KEY", "")
_LLM_BASE_URL   = os.getenv("OPENAI_BASE_URL", "https://openrouter.ai/api/v1")
_LLM_MODEL      = os.getenv("LLM_MODEL",       "openai/gpt-4o-mini")

chat_llm = ChatOpenAI(
    model       = _LLM_MODEL,
    base_url    = _LLM_BASE_URL,
    api_key     = _OPENROUTER_KEY,
    temperature = 0.7,
    max_retries = 3,
)

# ── Pydantic models ────────────────────────────────────────────────────────

class Task(BaseModel):
    id:                int
    title:             str
    goal:              str
    bullets:           List[str]
    target_words:      int
    tags:              List[str] = Field(default_factory=list)
    require_research:  bool      = False
    require_citations: bool      = False
    require_code:      bool      = False


# ── Helpers ────────────────────────────────────────────────────────────────

def _safe_parse_json(text: str, fallback=None):
    text = text.strip()
    try:
        return json.loads(text)
    except Exception:
        pass
    for pattern in (r"\{[\s\S]*\}", r"\[[\s\S]*\]"):
        m = re.search(pattern, text)
        if m:
            try:
                return json.loads(m.group())
            except Exception:
                pass
    return fallback


def _safe_slug(title: str) -> str:
    s = title.strip().lower()
    s = re.sub(r"[^\w\s-]", "", s)
    s = re.sub(r"\s+", "_", s).strip("_")
    return s[:80] or "blog"


def _tavily_search(query: str, max_results: int = 5) -> list[dict]:
    if not TAVILY_AVAILABLE:
        return []
    try:
        if _TAVILY_NEW:
            tool    = _TavilyTool(max_results=max_results)
            results = tool.invoke({"query": query}) or []
            if results and isinstance(results[0], dict) and "url" in results[0]:
                return [
                    {
                        "title":        r.get("title") or "",
                        "url":          r.get("url")   or "",
                        "snippet":      r.get("content") or r.get("snippet") or "",
                        "published_at": r.get("published_date") or r.get("published_at"),
                        "source":       r.get("source"),
                    }
                    for r in results if r.get("url")
                ]
        else:
            tool    = _TavilyTool(max_results=max_results)
            results = tool.invoke({"query": query}) or []

        return [
            {
                "title":        r.get("title") or "",
                "url":          r.get("url")   or "",
                "snippet":      r.get("content") or r.get("snippet") or "",
                "published_at": r.get("published_date") or r.get("published_at"),
                "source":       r.get("source"),
            }
            for r in results if r.get("url")
        ]
    except Exception:
        return []


# ── Static routes ──────────────────────────────────────────────────────────

@app.route("/")
def index():
    return send_from_directory(str(BASE_DIR), "index.html")


# ── API: Router ────────────────────────────────────────────────────────────

ROUTER_SYSTEM = """\
You are a routing module for a technical blog planner.
Decide whether web research is needed BEFORE planning.

Modes:
- closed     (need_research=false): evergreen topics (concepts, fundamentals)
- hybrid     (need_research=true) : mostly evergreen but needs fresh examples/tools
- open_book  (need_research=true) : volatile — news, weekly roundups, rankings, pricing

If need_research=true output 3–6 high-signal, scoped queries.

Respond ONLY with raw JSON (no markdown fences):
{"need_research": true, "mode": "hybrid", "reason": "...", "queries": ["q1", "q2"]}
"""


@app.route("/api/router", methods=["POST", "OPTIONS"])
def api_router():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data           = request.get_json(force=True) or {}
    topic          = data.get("topic", "")
    mode_override  = data.get("mode_override", "auto")
    force_research = data.get("force_research", False)

    try:
        raw = chat_llm.invoke([
            SystemMessage(content=ROUTER_SYSTEM),
            HumanMessage(content=f"Topic: {topic}"),
        ]).content
        decision = _safe_parse_json(raw, {}) or {}

        if mode_override != "auto":
            decision["mode"]          = mode_override
            decision["need_research"] = mode_override in ("hybrid", "open_book")
        if force_research:
            decision["need_research"] = True

        return jsonify({
            "mode":          decision.get("mode", "closed"),
            "need_research": decision.get("need_research", False),
            "reason":        decision.get("reason", ""),
            "queries":       decision.get("queries", []),
        })
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ── API: Research ──────────────────────────────────────────────────────────

RESEARCH_SYSTEM = """\
You are a research synthesizer for technical writing.
Given raw web search results, produce a deduplicated list of evidence items.

Rules:
- Only include items with a non-empty url.
- Prefer authoritative sources.
- Keep snippets under 100 words.
- Deduplicate by URL.
- If published date present, format YYYY-MM-DD; else null.

Respond ONLY with a JSON array (no markdown):
[{"title":"...","url":"https://...","snippet":"...","source":"...","published_at":"2025-01-01"}]
"""


@app.route("/api/research", methods=["POST", "OPTIONS"])
def api_research():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data    = request.get_json(force=True) or {}
    queries = data.get("queries", [])[:10]

    try:
        raw_results: list[dict] = []
        for q in queries:
            raw_results.extend(_tavily_search(q, max_results=5))

        if not raw_results:
            resp = chat_llm.invoke([
                SystemMessage(content=RESEARCH_SYSTEM),
                HumanMessage(content=f"Queries attempted: {queries}\nGenerate 4 realistic evidence stubs."),
            ]).content
            evidence_list = _safe_parse_json(resp, []) or []
        else:
            resp = chat_llm.invoke([
                SystemMessage(content=RESEARCH_SYSTEM),
                HumanMessage(content=f"Raw results:\n{json.dumps(raw_results[:30], indent=2)}"),
            ]).content
            evidence_list = _safe_parse_json(resp, []) or []

        seen = {}
        for ev in evidence_list:
            if isinstance(ev, dict) and ev.get("url"):
                seen[ev["url"]] = ev

        return jsonify({"evidence": list(seen.values())})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ── API: Orchestrate ───────────────────────────────────────────────────────

ORCH_SYSTEM = """\
You are a senior technical writer. Produce a JSON blog plan with exactly 5 sections.

The model must autonomously decide:
- Whether to include code snippets (set require_code=true on relevant sections)
- Whether citations are needed (set require_citations=true where appropriate)
- The blog kind that best fits the topic

Output ONLY raw JSON (no markdown):
{
  "blog_title": "...", "audience": "...", "tone": "...",
  "blog_kind": "explainer|tutorial|news_roundup|comparison|system_design",
  "constraint": ["..."],
  "tasks": [
    {
      "id": 1, "title": "...", "goal": "One sentence.",
      "bullets": ["b1","b2","b3"], "target_words": 350,
      "tags": ["t1","t2"],
      "require_research": false, "require_citations": false, "require_code": false
    }
  ]
}
"""


@app.route("/api/orchestrate", methods=["POST", "OPTIONS"])
def api_orchestrate():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data     = request.get_json(force=True) or {}
    topic    = data.get("topic", "")
    mode     = data.get("mode", "closed")
    evidence = data.get("evidence", [])
    blog_kind = data.get("blog_kind", "auto")

    try:
        ev_txt = "\n".join(f"- {e.get('title','')} | {e.get('url','')}" for e in evidence[:16])
        raw = chat_llm.invoke([
            SystemMessage(content=ORCH_SYSTEM),
            HumanMessage(content=(
                f"Topic: {topic}\nMode: {mode}\n"
                f"Blog kind hint: {blog_kind}\n"
                f"Evidence:\n{ev_txt or '(none)'}"
            )),
        ]).content

        plan = _safe_parse_json(raw, {}) or {}
        if "tasks" not in plan:
            raise ValueError("Orchestrator returned invalid plan (no tasks key)")

        return jsonify({"plan": plan})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ── API: Write Section ─────────────────────────────────────────────────────

WORKER_SYSTEM = """\
You are a senior technical writer. Write ONE section of a technical blog post in Markdown.
Start with ## <Section Title>. Cover ALL bullets. Stay within ±15% of target_words.
Output ONLY the section markdown — no blog H1, no extra commentary.
If require_code=true include at least one correct code snippet.
If require_citations=true cite evidence URLs as Markdown links ([Source](URL)).
Style: short paragraphs, bullets where helpful, code fences for code.
"""


@app.route("/api/write_section", methods=["POST", "OPTIONS"])
def api_write_section():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data     = request.get_json(force=True) or {}
    task     = data.get("task", {})
    plan     = data.get("plan", {})
    mode     = data.get("mode", "closed")
    evidence = data.get("evidence", "")

    bullets_text = "\n- " + "\n- ".join(task.get("bullets", []))
    try:
        raw = chat_llm.invoke([
            SystemMessage(content=WORKER_SYSTEM),
            HumanMessage(content=(
                f"Blog title: {plan.get('blog_title','')}\n"
                f"Audience: {plan.get('audience','')}\nTone: {plan.get('tone','')}\n"
                f"Blog kind: {plan.get('blog_kind','')}\nMode: {mode}\n\n"
                f"Section title: {task.get('title','')}\nGoal: {task.get('goal','')}\n"
                f"Target words: {task.get('target_words', 300)}\n"
                f"require_code: {task.get('require_code', False)}\n"
                f"require_citations: {task.get('require_citations', False)}\n"
                f"Bullets:{bullets_text}\n\n"
                f"Evidence:\n{evidence}"
            )),
        ]).content.strip()
        return jsonify({"section_md": raw})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ── API: Merge sections ────────────────────────────────────────────────────

@app.route("/api/merge", methods=["POST", "OPTIONS"])
def api_merge():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data            = request.get_json(force=True) or {}
    blog_title      = data.get("blog_title", "Untitled Blog")
    section_results = data.get("section_results", [])

    try:
        ordered   = sorted(section_results, key=lambda x: x.get("id", 0))
        body      = "\n\n".join(s["md"] for s in ordered).strip()
        merged_md = f"# {blog_title}\n\n{body}\n"
        return jsonify({"merged_md": merged_md})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ── API: Finalise ──────────────────────────────────────────────────────────

@app.route("/api/finalise", methods=["POST", "OPTIONS"])
def api_finalise():
    """Save final markdown to disk."""
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data       = request.get_json(force=True) or {}
    md         = data.get("merged_md", "")
    blog_title = data.get("blog_title", "blog")

    filename = _safe_slug(blog_title) + ".md"
    out_path = BASE_DIR / filename
    out_path.write_text(md, encoding="utf-8")
    print(f"[BlogForge] Saved → {out_path}")

    return jsonify({"final_markdown": md, "saved_to": filename})


# ── Run ────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    port  = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "1") == "1"

    print("=" * 62)
    print("  BlogForge AI v2 — by Nayyab Malik")
    print(f"  Server   : http://localhost:{port}")
    print(f"  LLM      : {_LLM_MODEL}  →  {_LLM_BASE_URL}")
    print(f"  API key  : {'✓ set (OPENAI_API_KEY)' if _OPENROUTER_KEY else '✗ OPENAI_API_KEY not set!'}")
    print(f"  Tavily   : {'✓ available' if TAVILY_AVAILABLE else '✗ not installed (pip install tavily-python)'}")
    print("=" * 62)

    if not _OPENROUTER_KEY:
        print("\n  ⚠️  WARNING: OPENAI_API_KEY is missing in your .env file!")
        print("  Add:  OPENAI_API_KEY=sk-or-v1-...\n")

    app.run(host="0.0.0.0", port=port, debug=debug)