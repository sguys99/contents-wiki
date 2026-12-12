// 조립 문구 조사(8-4): 받침에 따라 을/를·이/가·은/는·과/와·으로/로
import { describe, expect, it } from "vitest";
import { coda, josa, withJosa } from "./josa.ts";
import { STATE_TEXT } from "./page-text.ts";

describe("josa", () => {
  it("한글 받침", () => {
    expect(withJosa("게시물", "을/를")).toBe("게시물을");
    expect(withJosa("그래프", "을/를")).toBe("그래프를");
    expect(withJosa("소재 보드", "을/를")).toBe("소재 보드를");
    expect(withJosa("인플루언서", "을/를")).toBe("인플루언서를");
    expect(withJosa("그래프 보기", "을/를")).toBe("그래프 보기를");
    expect(withJosa("사람", "이/가")).toBe("사람이");
    expect(withJosa("제품", "은/는")).toBe("제품은");
  });

  it("으로/로: ㄹ 받침은 로", () => {
    expect(withJosa("서울", "으로/로")).toBe("서울로");
    expect(withJosa("목록", "으로/로")).toBe("목록으로");
    expect(withJosa("보기", "으로/로")).toBe("보기로");
  });

  it("영문·숫자 끝: 읽는 소리", () => {
    expect(withJosa("EG200", "과/와")).toBe("EG200과"); // 이백
    expect(withJosa("MG200", "은/는")).toBe("MG200은");
    expect(withJosa("4DROPS", "과/와")).toBe("4DROPS와"); // 에스
    expect(withJosa("4DROPS", "은/는")).toBe("4DROPS는");
    expect(withJosa("EG200·MG200", "이/가")).toBe("EG200·MG200이");
    expect(withJosa("Valeri Dark(V)", "을/를")).toBe("Valeri Dark(V)를");
    expect(withJosa("12", "이/가")).toBe("12가");
    expect(withJosa("10", "이/가")).toBe("10이"); // 십
    expect(withJosa("1000", "은/는")).toBe("1000은"); // 천
    expect(withJosa("HTML", "을/를")).toBe("HTML을"); // 엘
  });

  it("판단할 수 없으면 두 꼴", () => {
    expect(coda("…")).toBeNull();
    expect(josa("★", "을/를")).toBe("을(를)");
  });

  it("데이터 영역 실패 문장(01 6.3)", () => {
    expect(STATE_TEXT.dataFail("그래프")).toBe("그래프를 불러오지 못했습니다.");
    expect(STATE_TEXT.dataFail("게시물")).toBe("게시물을 불러오지 못했습니다.");
  });
});
