<p align="center">
  <img src="docs/hero.svg" alt="FigurineFlow 피규어 제작 워크벤치" width="100%">
</p>

<h1 align="center">FigurineFlow · 피규어 제작 워크벤치</h1>

<p align="center">참고 사진부터 색상별 부품 분할, FDM 출력과 조립 설명서까지 한 프로젝트에서 관리하세요.</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.ja.md">日本語</a> · <b>한국어</b><br>
  <a href="https://github.com/leytonliu/FigurineFlow/releases/latest">다운로드</a> ·
  <a href="docs/quickstart.md">그림으로 보는 사용법</a> ·
  <a href="https://github.com/leytonliu/FigurineFlow/issues">문제 신고</a> ·
  <a href="LICENSE">라이선스</a>
</p>
<p align="center">
  <img alt="최신 버전" src="https://img.shields.io/github/v/release/leytonliu/FigurineFlow?color=8062ef">
  <img alt="Python 3.11 이상" src="https://img.shields.io/badge/Python-3.11%2B-3676ab">
  <img alt="지원 에이전트" src="https://img.shields.io/badge/agent-Codex%20%7C%20Claude%20Code-f97316">
  <img alt="MIT 라이선스" src="https://img.shields.io/badge/license-MIT-64748b">
</p>

<table>
  <tr>
    <td width="50%" valign="top" align="center"><a href="examples/mario/README.md"><img src="docs/turntable.gif" width="100%" alt="마리오 조립 모델 회전 미리보기"></a><br><b>마리오 · 180 mm</b><br>참고 사진 여섯 장에서 시작해 31개 부품을 9개 플레이트에 나눠 출력한 과정을 살펴보세요.</td>
    <td width="50%" valign="top" align="center"><a href="examples/bud/README.md"><img src="docs/explode.gif" width="100%" alt="버섯의 갓과 몸통, 눈 두 개를 분리한 모습"></a><br><b>꼬마 버섯 · 64 mm</b><br>네 개의 STL이 들어 있는 예제입니다. 복사본에서 갓을 분리하고 눈이 들어갈 자리를 확인해 보세요.</td>
  </tr>
</table>

## FigurineFlow란?

FigurineFlow는 내 컴퓨터의 브라우저에서 실행하는 작업실입니다. 사진 위에 수정할 곳을 표시하고, 모델을 돌려 보며 조립 방향을 확인하고, 실제 출력 결과를 해당 버전에 기록할 수 있습니다. 이미 분할한 STL이나 배치를 마친 3MF가 있다면 필요한 단계부터 시작하세요.

<table>
  <tr>
    <td width="50%" valign="top"><b>🧩 한 부품만 다시 작업하기</b><br><br>눈동자만 고치고 싶다면 해당 파일만 선택하세요. 같은 단계의 나머지 부품은 그대로 두고, 수정 전후 이미지를 겹쳐 비교할 수 있습니다.</td>
    <td width="50%" valign="top"><b>🛠️ 에이전트와 작업 나누기</b><br><br>11개의 프로젝트 스킬에 모델링과 출력 검토 절차를 담았습니다. Codex 또는 Claude Code에 현재 단계의 작업을 맡기고 결과를 직접 확인하세요.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><b>🎨 배치와 출력 경로 확인하기</b><br><br>색상별로 배치를 미리 시험하고, Bambu Studio 프로젝트에서 부품을 찾아보세요. 플레이트별로 다시 슬라이싱한 뒤 경고와 압출 기록을 확인할 수 있습니다.</td>
    <td width="50%" valign="top"><b>📖 조립 설명서 만들기</b><br><br>완성 사진을 표지로 고르고 부품 번호, 조립 순서, 단계별 그림을 편집하세요. 부품 목록은 CSV로, 설명서는 인쇄 창에서 PDF로 저장합니다.</td>
  </tr>
</table>

## 제작 과정

| 미리보기 | 단계 | 확인할 내용 |
| :---: | --- | --- |
| <img src="examples/mario/views.webp" width="160" alt="여러 방향에서 본 참고 사진"> | **01 참고 자료** | 기준 사진과 완성 높이를 정하고 꼭 살릴 특징을 표시합니다. |
| <img src="examples/mario/stitch.webp" width="160" alt="멜빵바지 봉제선의 곡면"> | **02 모델링** | 같은 각도에서 윤곽과 표면을 비교합니다. 옷의 봉제선이 꺾이거나 끊기는 곳도 살펴봅니다. |
| <img src="examples/mario/split.webp" width="160" alt="색상별로 분리한 부품"> | **03 부품 분할** | 색 경계에 맞춰 나누고 부품 번호, 맞물릴 부품, 끼우는 방향을 기록합니다. |
| <img src="examples/mario/socket.webp" width="160" alt="눈 주변의 홈을 고치기 전과 후"> | **04 가조립** | 끼우는 도중에 걸리지 않는지, 끝까지 끼웠을 때 홈이 드러나지 않는지 확인합니다. |
| <img src="docs/layout.png" width="160" alt="색상별 배치 초안"> | **05 플레이트 배치** | 바닥에 닿는 면, 서포트 자국, 적층 무늬와 Z 심을 고려해 방향을 고릅니다. |
| <img src="docs/plates.png" width="160" alt="플레이트별 슬라이싱 결과"> | **06 재슬라이싱** | 최종 3MF의 각 플레이트를 다시 슬라이싱하고 첫 레이어와 경고를 검토합니다. |
| <img src="examples/mario/eyes.webp" width="160" alt="여러 색으로 나눈 눈 부품"> | **07 시험 출력** | 출력한 부품을 접착하기 전에 끼워 보고, 틈과 표면 상태, 세웠을 때의 안정성을 기록합니다. |
| <img src="docs/guide.png" width="160" alt="조립 설명서 편집 화면"> | **08 조립 및 공유** | 부품 목록을 대조하고, 설명서에 좌우 구분과 조립 순서를 표시합니다. |

## 시작하기

워크벤치를 열려면 **Python 3.11 이상**과 최신 브라우저가 필요합니다. 실제 평면 절단에는 **Blender**, 플레이트별 재슬라이싱에는 호환되는 **Bambu Studio**가 필요합니다. 현재 앱의 메뉴와 버튼은 중국어 간체로 표시됩니다.

### 에이전트에게 설치 맡기기

Codex 또는 Claude Code에 다음 문장을 보내세요.

> https://github.com/leytonliu/FigurineFlow 저장소를 복제하고 AGENTS.md를 읽어 줘. Python과 로컬 도구가 준비되어 있는지 확인한 뒤 워크벤치를 실행해 줘. 기존 프로젝트는 그대로 두고 꼬마 버섯 예제의 복사본으로 시작할게.

### 직접 실행하기

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

Windows에서는 `start-windows.cmd`를 더블 클릭해도 됩니다. macOS와 Linux에서는 `sh start-mac.command`를 실행하세요. 브라우저가 자동으로 열리지 않으면 [로컬 워크벤치](http://127.0.0.1:8767/)에 접속하세요. 작업 중에는 터미널을 열어 두고, 종료할 때는 Ctrl+C를 누릅니다.

### 첫 작업 요청하기

1. **小灯菇 → 打开示例副本**을 눌러 꼬마 버섯을 복사합니다. **分解** 슬라이더를 움직여 각 부품을 살펴봅니다.
2. **平面拆件**에서 `02-orange.stl`을 고르고 Z축 46 mm 지점의 절단면을 미리 봅니다. 이 값은 꼬마 버섯의 갓에 맞춘 예시입니다.
3. 직접 자르려면 **执行拆件**을 누릅니다. 에이전트에게 맡기려면 아래와 같이 요청을 적고 **交给 Codex**를 누른 뒤 생성된 작업 내용을 복사해 이 저장소에서 연 에이전트 대화에 붙여 넣습니다.

> 주황색 갓만 Z축 46 mm에서 잘라 줘. 원래 조립 좌표를 유지하고 고정 핀은 추가하지 마. 잘린 두 부품이 모두 닫힌 입체인지 확인하고 같은 각도에서 절단 전후를 보여 줘.

결과를 확인한 뒤 다음 단계로 넘어갑니다. [도구 경로 설정과 사용 예시](docs/quickstart.md) · [명령줄 안내](docs/cli.md) · [프로젝트 스킬](.agents/skills)

## 주요 화면

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/studio.png" width="100%" alt="프로젝트 목록과 마리오 회전 미리보기"><br><b>프로젝트 보관함</b><br>마리오를 드래그해 36개 각도에서 살펴보거나, 이전에 저장한 프로젝트를 엽니다.</td>
    <td width="50%" valign="top"><img src="docs/bud.png" width="100%" alt="꼬마 버섯의 네 부품을 펼친 화면"><br><b>분해도</b><br>부품을 하나씩 숨기거나 따로 띄워서 조립 후 가려지는 면을 살펴봅니다.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/cut.png" width="100%" alt="버섯 갓의 절단면 미리보기"><br><b>절단면 미리보기</b><br>축과 위치를 바꾸며 절단면이 모델과 만나는 선을 확인합니다.</td>
    <td width="50%" valign="top"><img src="docs/review.png" width="100%" alt="눈 주변 홈의 수정 전후 비교"><br><b>수정 전후 비교</b><br>정면에서는 눈에 띄지 않던 홈의 벽이 옆에서 보입니다.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/plates.png" width="100%" alt="마리오 A1 플레이트 목록"><br><b>플레이트별 부품 찾기</b><br>마리오 사례에서 A1 최종판의 부품 번호와 슬라이싱 경고를 살펴보세요.</td>
    <td width="50%" valign="top"><img src="docs/guide.png" width="100%" alt="A4 조립 설명서의 표지와 단계 편집"><br><b>조립 설명서 편집</b><br>사진과 부품 목록을 고르고 단계 순서를 바꾼 뒤 A4 미리보기로 확인합니다.</td>
  </tr>
</table>

## 데이터와 라이선스

- 프로젝트는 기본적으로 사용자 홈 폴더의 `.figurineflow`에 저장됩니다. 에이전트에게 전달하는 작업 내용에는 로컬 파일 경로가 포함됩니다. 외부 서비스에 보내기 전에 내용을 확인하세요.
- 배치 초안은 부품의 외접 사각형을 기준으로 계산한 CSV입니다. 실제 3MF를 저장하기 전에 Bambu Studio에서 서포트, 베드 접촉면과 출력 금지 영역을 확인하세요. 출력과 공개 업로드는 사용자가 직접 진행합니다.
- 코드, 스킬, 템플릿과 자체 제작한 꼬마 버섯은 [MIT 라이선스](LICENSE)를 따릅니다. [마리오 사례](examples/mario/README.md)의 캐릭터, 상표와 이미지에는 이 라이선스가 적용되지 않습니다. 원본 모델과 출력용 프로젝트는 공개 저장소에 포함되지 않습니다.

단계별 검토 방식은 [Charakuru](https://github.com/nanocle/Charakuru), 화면 디자인은 [React Bits](https://reactbits.dev/)에서 영감을 받았습니다. [설계 배경](docs/design.md) · [기여 안내](CONTRIBUTING.md)
