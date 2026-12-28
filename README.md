# ToiletMap

주변 화장실을 지도에서 찾고 비밀번호, 열쇠 필요 여부, 층수, 휴지 비치 여부, 별점과 메모를 기록하는 웹 애플리케이션입니다. 사용자는 잘못된 정보를 신고하고, 관리자는 신고 내역에서 해당 장소를 확인하고 수정할 수 있습니다.

- **지도와 검색** — 네이버 지도로 저장 장소를 표시하고 카카오 장소 검색으로 새 장소를 찾습니다.
- **현위치** — 브라우저 위치 정보를 우선 사용하고, 위치를 얻지 못하면 네이버 클라우드 Geolocation을 통해 IP 기반의 대략적인 위치를 조회합니다.
- **모바일 UI** — 바텀시트, 목록 스와이프, 당겨서 새로고침, 라이트·다크 테마와 PWA를 지원합니다.

| 구분 | 기술 |
| --- | --- |
| 서버 | Java 17, Spring Boot 3.5.0, Spring Security, Spring Data JPA, MariaDB |
| 화면 | Thymeleaf, HTML, CSS, JavaScript ES 모듈, SVG |
| 외부 연동 | 네이버 지도 API, 네이버 클라우드 Geolocation API, 카카오 장소 검색 API |

## 프론트엔드 설계

지도와 목록은 여러 종류의 장소를 표시할 수 있도록 공통 기능으로 구성합니다. 화장실 도메인은 어떤 정보를 표시하고 어떻게 편집할지 결정합니다. API 계층은 서버의 요청·응답 형식을 화면에서 사용하는 모델과 연결합니다.

### 어디를 수정하면 되나요?

| 변경할 기능 | 먼저 확인할 파일 |
| --- | --- |
| 지도 초기화, 카메라 이동·확대, 마커 생성·선택·클러스터링, 목록 조회 | [core/map.js](web/js/core/map.js) |
| 위치 권한, GPS 추적, IP 기반 위치 조회 시점 | [core/location.js](web/js/core/location.js) |
| 검색어 입력, 자동완성, 최근 검색, 모바일 키보드 | [core/search.js](web/js/core/search.js) |
| 바텀시트 높이·제스처, 목록 스와이프, 필터 메뉴 | [core/sheet.js](web/js/core/sheet.js) |
| 공통 초기화, DOM 도우미, 터치·키보드 입력, 당겨서 새로고침 | [core/common.js](web/js/core/common.js) |
| 첫 화면 테마 적용, 저장된 테마 복원 | [core/theme.js](web/js/core/theme.js) |
| 로그인 화면, 지도 화면 시작 | [pages/login.js](web/js/pages/login.js), [pages/map.js](web/js/pages/map.js) |
| 화장실 카드, 마커 아이콘, 표시 문구 | [domains/toilet/card.js](web/js/domains/toilet/card.js) |
| 등록·수정·삭제, 신고 처리, 행별 동작 | [domains/toilet/index.js](web/js/domains/toilet/index.js) |
| HTTP 직렬화, CSRF 헤더, 공통 오류 처리 | [core/http.js](web/js/core/http.js) |

### 초기화 순서

[공통 헤드](web/html/core/base.html)는 첫 화면에 테마를 적용하기 위해 `theme.js`를 먼저 실행합니다. 이어서 ES 모듈인 `common.js`가 공통 이벤트와 지도 인증 실패 콜백을 등록합니다. 지도 SDK와 페이지 진입점은 이 순서에 의존합니다. 로그인 화면과 지도 화면은 같은 당겨서 새로고침 처리를 사용합니다.

### 공통 지도와 도메인의 연결

[지도 진입점](web/js/pages/map.js)에서 도메인 생성 함수를 공통 지도에 전달합니다.

```js
import { startPlaceMap } from '../core/map.js';
import { createToiletDomain } from '../domains/toilet/index.js';

startPlaceMap(createToiletDomain);
```

공통 지도는 선택한 행, 지도 중심, 검색어, 로딩 상태를 관리합니다. 도메인 생성 함수는 목록을 다시 조회하는 `reloadCurrent`, 수정 결과를 반영하는 `updateSaved`, 새 장소를 표시하는 `showCreated` 등을 전달받습니다. 생성 함수가 반환하는 객체는 다음 기능을 제공합니다.

| 반환 항목 | 역할 |
| --- | --- |
| `labels`, `filterSelector`, `defaultFilter` | 목록 문구, 필터 요소와 기본값 지정 |
| `loadPlaces` | 조회 조건과 취소 신호를 받아 `{ items, ended }` 반환 |
| `renderCard`, `markerLabel`, `markerIcon`, `appendClusterInfo` | 카드, 마커와 동일 위치 선택 목록에 도메인 정보 표시 |
| `edit`, `attachActions` | 편집기 열기와 권한별 행 동작 연결 |

목록의 한 항목은 `{ place, data }`입니다. `place`에는 장소명, 도로명 주소, 위도·경도와 외부 장소 ID가 들어갑니다. `data`에는 저장한 화장실 정보가 들어갑니다. 검색 결과에 저장 정보가 없으면 추가 버튼을 표시합니다.

**외부 장소 ID와 저장 레코드 ID를 구분합니다.** 등록할 때는 `place.placeId`를 사용하고, 수정·삭제와 신고 대상 지정에는 `data.id`를 사용합니다. 신고 자체의 ID는 별도로 관리합니다.

### 마커를 다른 도메인에 재사용하기

[공통 지도](web/js/core/map.js)의 `createPlacePin`은 `place.latitude`와 `place.longitude`로 좌표를 만듭니다. `renderPins`는 좌표와 배율에 맞춰 묶음을 계산하고 네이버 지도 마커를 생성하거나 재사용합니다. 장소 종류가 바뀌어도 이 좌표 형식과 아래 인터페이스를 유지하면 같은 코드를 사용할 수 있습니다.

| 도메인이 제공하는 함수 | 역할 |
| --- | --- |
| `markerIcon(maps, data, active)` | 검색 결과, 저장 장소, 선택 상태에 맞는 HTML 아이콘과 크기·기준점 반환 |
| `markerLabel(place, data)` | 마커 제목 반환 |
| `markerAddress(place, data)` | 같은 좌표의 장소 목록에 표시할 주소 반환. 생략하면 도로명 주소 사용 |
| `appendClusterInfo(button, row)` | 같은 좌표의 장소 선택 버튼에 별점 등 추가 정보 표시 |

예를 들어 붕어빵 지도에서는 영업 상태를 카드와 아이콘에 표시하고, 장소 선택 버튼에 가격을 추가할 수 있습니다. 미등록 검색 결과는 `data`가 없을 수 있습니다. 아이콘의 HTML에는 지도 터치 처리에 쓰는 `.pin-target`을 유지합니다.

저장 버튼을 누르면 도메인이 API로 등록한 뒤 `showCreated`를 호출합니다. 공통 지도는 목록을 다시 조회해 반환된 장소를 마커로 표시합니다. 지도에서 임의 좌표를 찍어 등록하는 기능은 별도의 입력 흐름이 필요합니다.

### HTML과 CSS

| 구분 | HTML | CSS |
| --- | --- | --- |
| 공통 | [core](web/html/core)에서 문서 헤드, 테마 버튼, 지도, 검색창, 바텀시트를 Thymeleaf 조각으로 제공 | [core](web/css/core)에서 색상과 글꼴, 레이아웃, 지도, 검색, 시트, 모달 관리 |
| 화장실 | [domains/toilet](web/html/domains/toilet)에서 헤더 버튼, 필터, 휴지 아이콘, 편집기와 신고 모달 제공 | [domains/toilet](web/css/domains/toilet)에서 카드, 편집기, 신고 화면 관리 |
| 페이지 | [index.html](web/html/index.html), [login.html](web/html/login.html), [update.html](web/html/update.html)이 기존 컨트롤러의 뷰 이름 유지 | [pages](web/css/pages)에서 지도 반응형 배치, 로그인, 상태 화면 관리 |

[공통 헤드](web/html/core/base.html)는 페이지가 전달한 스타일시트 링크를 공통 CSS 뒤에 배치합니다. [지도 템플릿](web/html/index.html)은 검색창에 도메인별 버튼을, 바텀시트에 제목과 필터를 전달합니다. 조각을 변경할 때는 JavaScript와 CSS가 참조하는 ID, 클래스, 폼 필드 이름과 접근성 속성을 함께 확인합니다.

[404 화면](web/html/error/404.html)은 서버 오류 템플릿입니다. [오프라인 화면](web/asset/offline.html)은 네트워크 연결이 끊긴 상황에서도 표시할 수 있는 독립적인 정적 문서입니다.

## API와 DTO 매핑

화면은 서비스 함수를 호출합니다. 서비스는 매퍼로 요청을 만들고 공통 HTTP 모듈을 호출한 뒤 응답을 화면 모델로 변환합니다. 아래 표는 프론트엔드에서 호출하는 13개 POST 요청을 정리한 것입니다.

| 기능 | URI 접두사 | 하위 경로 | 서비스 |
| --- | --- | --- | --- |
| 로그인 | `/rest/auth` | `/login` | [service.js](web/js/core/api/service.js) · `login` |
| IP 기반 위치 조회 | `/rest/location` | `/location` | [service.js](web/js/core/api/service.js) · `getApproximateLocation` |
| 장소 조회·등록·수정·삭제 | `/rest/place` | `/nearby`, `/search`, `/add`, `/update`, `/delete` | [place.js](web/js/domains/toilet/api/place.js) |
| 신고 조회·접수·처리 | `/rest/reports` | `/count`, `/submit`, `/inbox`, `/entry`, `/pending`, `/resolve` | [report.js](web/js/domains/toilet/api/report.js) |

### 변경 범위

| 서버 변경 사항 | 프론트엔드 수정 위치 |
| --- | --- |
| 로그인·위치 URI | [core/api/endpoints.js](web/js/core/api/endpoints.js) |
| 로그인 폼 인코딩, 실패 횟수·잠금 헤더, 위치 응답 좌표 | [core/api/mapper.js](web/js/core/api/mapper.js) |
| 장소·신고 URI | [domains/toilet/api/endpoints.js](web/js/domains/toilet/api/endpoints.js) |
| 장소·신고 요청 필드, 응답 DTO, 검색 종료 조건 | [domains/toilet/api/mapper.js](web/js/domains/toilet/api/mapper.js) |
| API별 오류와 호출 순서 | 해당 서비스 함수 |
| 공통 요청 형식, 인증 만료, 네트워크 오류 | [core/http.js](web/js/core/http.js) |

로그인 주소를 바꿀 때는 [로그인 폼](web/html/login.html)의 기본 제출 주소인 `action`도 함께 변경합니다. 로그인은 URL 인코딩한 폼을 사용하고 나머지 요청은 JSON을 사용합니다. 위치 버튼의 GPS 추적은 [core/location.js](web/js/core/location.js)가 담당하며, IP 기반 위치 조회만 서버에 요청합니다.

### 주요 필드 대응표

| 서버 요청 또는 응답 | 화면 모델 | 용도 |
| --- | --- | --- |
| 주변 조회의 `placeInfoDTO` | `place` | 저장 장소의 기본 정보 |
| 검색의 `place_name`, `x`, `y` | `place.title`, `place.longitude`, `place.latitude` | 검색 결과 표시와 지도 좌표 |
| 검색의 `toiletDTO` | `data` | 해당 장소에 저장된 화장실 정보 |
| 등록·수정 요청의 `place_id` | `place.placeId` | 외부 장소 식별자 |
| `score`, `paperAvailable` | `rating`, `hasPaper` | 별점과 휴지 비치 여부 |
| `manPW`, `manNeedKey` | `access.man.password`, `access.man.needsKey` | 남자 화장실 출입 정보 |
| `womanPW`, `womanNeedKey` | `access.woman.password`, `access.woman.needsKey` | 여자 화장실 출입 정보 |
| 신고 응답의 `toiletId` | `recordId` | 신고 대상 레코드 |
| IP 위치 응답의 `lat`, `long` 또는 `lng` | 숫자형 `lat`, `lng` | 지도 중심 좌표 |

예를 들어 서버가 휴지 비치 필드를 `paperAvailable`에서 `hasPaper`로 바꾼다면, [화장실 매퍼](web/js/domains/toilet/api/mapper.js)의 `fromToilet`에서 읽는 응답 키와 `saveBody`에서 보내는 요청 키를 각각 확인합니다. 응답만 바뀌었다면 요청 키는 유지합니다. 화면 모델의 `hasPaper`와 HTML 입력 요소의 이름은 그대로 둘 수 있습니다.

## 다른 장소 도메인으로 확장하기

1. `web/js/domains/<도메인>/api/`에 경로, 매퍼, 서비스를 작성합니다. 주변 조회와 검색 모두 공통 목록 형식으로 변환합니다.
2. 새 도메인의 카드, 마커, 필터와 편집 동작을 구현하고 위의 도메인 생성 함수와 같은 인터페이스로 반환합니다.
3. `web/html/domains/<도메인>/`과 `web/css/domains/<도메인>/`에 전용 화면을 작성합니다. 페이지 진입점에서 새 생성 함수를 연결하고 해당 Thymeleaf 조각과 CSS를 선택합니다.
4. 지도 제공자에 등록되지 않은 노점처럼 좌표를 직접 지정해야 하는 경우에는 별도의 위치 선택 흐름과 서버 저장 방식을 설계합니다.

## 변경 후 검증

저장소 루트에서 Node.js 22.7 이상으로 프론트엔드 테스트를 실행합니다.

```sh
node --test src/test/js/*.mjs
```

- [api.test.mjs](src/test/js/api.test.mjs)는 모의 HTTP 응답으로 로그인, 좌표 변환, 조회·저장·신고 요청, 오류 및 취소 처리를 확인합니다.
- [place-map.test.mjs](src/test/js/place-map.test.mjs)는 목록 형식, 페이지 처리, 다른 도메인의 마커 생성, 클러스터링, 배율과 정적 리소스 참조를 확인합니다.

Spring MVC와 정적 리소스 연결은 [WebFlowTest](src/test/java/com/razett/toiletmap/WebFlowTest.java)로 확인합니다.

```sh
./gradlew test --tests com.razett.toiletmap.WebFlowTest
```

정적 파일을 추가하거나 이동하면 [서비스 워커](web/serviceworker.js)의 `files` 목록과 캐시 버전을 갱신합니다. 배포 후에는 기존에 설치한 PWA에서도 새 파일이 로드되는지 확인합니다. 실제 GPS 권한, 지도 타일 렌더링, 터치 제스처는 모바일 기기에서 별도로 확인합니다.
