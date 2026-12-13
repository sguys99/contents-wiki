"""운영 문서 크기 상한과 문서 지도 경로 점검 (CLAUDE.md 운영 규칙 13).

AGENTS.md, CLAUDE.md와 작업 계획 docs/plan.md가 길어지지 않게 막고,
문서 지도와 Codex 스킬이 가리키는 파일이 실제로 있는지 확인한다.
상한을 넘으면 내용을 docs/decisions.md, docs/archive/ 등으로 옮긴다. 상한 자체를 올리지 않는다.
"""

import re
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[2]

# (경로, 최대 줄 수, 최대 바이트). 바이트 상한은 한 줄이 아주 긴 메모로 줄 수 상한을 피하는 것을 막는다.
BUDGETS = [
    ("AGENTS.md", 250, 24_000),
    ("CLAUDE.md", 250, 24_000),
    ("docs/plan.md", 250, 24_000),
]

DOC_MAPS = ["AGENTS.md", "CLAUDE.md", "docs/plan.md"]

# 이 레포 밖(ai-wiki 레포)의 경로. CLAUDE.md 외부 참고 자료 표에 나온다.
EXTERNAL = {"docs/graph-design-plan.md", "docs/graph-spec/"}

PATH_RE = re.compile(r"`((?:docs/|archive/|web/)[^`\s]*)`")


@pytest.mark.parametrize("name", ["ingest-post", "write-wiki", "create-content"])
def test_codex_skill_entrypoint(name):
    """Codex가 공통 스킬과 그 안의 상대 경로를 같은 폴더에서 찾을 수 있어야 한다."""
    folder = REPO / ".agents" / "skills" / name
    assert folder.samefile(REPO / ".claude" / "skills" / name)
    text = (folder / "SKILL.md").read_text(encoding="utf-8")
    start, header, body = re.split(r"^---$", text, maxsplit=2, flags=re.MULTILINE)
    assert not start and body.strip()
    meta = yaml.safe_load(header)
    assert meta["name"] == name and meta["description"].strip()
    for path in re.findall(r"\]\(((?:references/|\.\./)[^)]+)\)", body):
        assert (folder / path).is_file(), path


@pytest.mark.parametrize("rel,max_lines,max_bytes", BUDGETS)
def test_doc_budget(rel, max_lines, max_bytes):
    data = (REPO / rel).read_bytes()
    lines = data.decode("utf-8").count("\n")
    assert lines <= max_lines, f"{rel}: {lines}줄 > {max_lines}줄. 완료 기록·결정은 docs/archive/, docs/decisions.md로 옮긴다"
    assert len(data) <= max_bytes, f"{rel}: {len(data)}B > {max_bytes}B. 긴 메모를 줄이거나 다른 문서로 옮긴다"


def open_task_lines(text: str) -> set[int]:
    """아직 안 끝난 작업 항목(`- [ ]`과 그 아래 들여쓴 줄)의 줄 번호. 앞으로 만들 파일 경로가 나와도 된다."""
    out, inside = set(), False
    for i, line in enumerate(text.splitlines()):
        if line.startswith("- [ ]"):
            inside = True
        elif line and not line.startswith((" ", "\t")):
            inside = False
        if inside:
            out.add(i)
    return out


def doc_paths(rel: str) -> list[str]:
    text = (REPO / rel).read_text(encoding="utf-8")
    skip = open_task_lines(text)
    out = []
    for m in PATH_RE.finditer(text):
        if text.count("\n", 0, m.start()) in skip:
            continue
        p = m.group(1)
        if p in EXTERNAL or "*" in p or "{" in p or re.search(r"-N\.", p):
            continue  # 외부 레포, glob, 자리표시자
        if not p.startswith("docs/"):
            p = "docs/" + p  # plan.md 상태 표의 `archive/...`, `web/...`는 docs/ 기준
        out.append(p)
    return out


@pytest.mark.parametrize("rel", DOC_MAPS)
def test_doc_map_paths_exist(rel):
    paths = doc_paths(rel)
    assert paths, f"{rel}에서 docs/ 경로를 하나도 찾지 못했다 (정규식 점검)"
    missing = sorted({p for p in paths if not (REPO / p).exists()})
    assert not missing, f"{rel}가 가리키는 문서가 없다: {', '.join(missing)}"
