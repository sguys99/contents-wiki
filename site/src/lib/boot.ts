// 부트 스크립트 (05 6절 1~3, 02 13절 "이미 로그인"). encrypt.mjs가 보호 페이지와 로그인 페이지 <head>에 인라인으로 넣고
// CSP script-src에 그 해시를 더한다. 첫 그리기 전에 vp-key를 읽어:
//   page  : 키 없음·만료·kid 불일치·WebCrypto 없음 → 화면을 가리고 /login/?next={경로+검색+해시}&reason=none|expired|rotated
//   login : 유효한 키가 있고 reason이 없으면 폼을 보이지 않고 next(같은 사이트 경로만) 또는 홈으로
// 규칙은 keystore.ts readKey·safeNext와 같다(시험 boot-7-12.test.ts가 둘을 같은 입력으로 비교한다).
// 개발 서버와 암호화 전 빌드(astro build만)에는 들어가지 않는다: 그때 페이지는 평문이고 로그인 검증값도 없다.

const SRC = `(function(B,K,M){var L=location,D=document.documentElement,s="none",x,i,a,r;
for(i=0;i<2;i++){try{a=i?localStorage:sessionStorage;r=a.getItem("vp-key")}catch(e){r=null}if(!r)continue;
try{x=JSON.parse(r)}catch(e){x=null}
s=!x||x.v!==1||typeof x.k!=="string"||x.k.length<40||typeof x.kid!=="string"?"none":!(x.exp>Date.now())?"expired":x.kid!==K?"rotated":"ok";
if(s!=="ok")try{sessionStorage.removeItem("vp-key");localStorage.removeItem("vp-key")}catch(e){}break}
var c=!!(window.crypto&&crypto.subtle);
if(M==="login"){if(s==="ok"&&c&&!/[?&]reason=/.test(L.search)){var n=new URLSearchParams(L.search).get("next");
if(!n||n.indexOf(B)!==0||n.indexOf("//")===0||/[\\\\\\s]/.test(n)||/^[a-z][\\w+.-]*:/i.test(n)||n.indexOf(B+"login/")===0||n.slice(B.length-1).split(/[?#]/)[0].indexOf("//")>=0)n=B;
D.style.visibility="hidden";L.replace(n)}return}
if(s==="ok"&&c)return;
D.style.visibility="hidden";L.replace(B+"login/?next="+encodeURIComponent(L.pathname+L.search+L.hash)+(c?"&reason="+s:""))})`;

export type GateMode = "page" | "login";

/** 인라인 부트 스크립트 본문(<script> 안 글자). 모든 보호 페이지에서 같은 글자라 CSP 해시가 하나다 */
export function gateScript(base: string, kid: string, mode: GateMode): string {
  const b = base.endsWith("/") ? base : `${base}/`;
  return `${SRC.replace(/\n/g, "")}(${JSON.stringify(b)},${JSON.stringify(kid)},${JSON.stringify(mode)});`;
}
