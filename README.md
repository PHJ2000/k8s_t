# 스케일노트 · Scale Note 1.0

Kubernetes 자동 확장 정책 두 개를 같은 CPU 수요로 비교합니다. 운영 환경에 부하를 보내거나 클러스터에 접속할 필요가 없습니다. 가상의 점심 피크, 이벤트 급등, 주기적 작업과 일정 수요를 살펴보고 15초 간격의 자체 수요를 가져오세요.

**[설치 없이 스케일노트 열기 · ScaleNote.html](portable/ScaleNote.html)** · 75 KiB

GitHub 파일 화면에서 **Download raw file**을 눌러 저장하고 브라우저로 여세요. 예제를 직접 바꾸고 정책 두 개를 비교하세요. 실제 클러스터와 통신하지 않습니다. [SHA-256](portable/SHA256SUMS.txt)으로 파일을 확인할 수 있습니다.

## 실행과 첫 비교

배포 파일 `ScaleNote.html`을 브라우저에서 열면 설치 없이 실행됩니다. 소스에서 같은 파일을 만들려면 Python 3.11 이상에서 다음 명령을 한 번 실행하세요. 표준 라이브러리만 사용합니다.

```sh
python -m app.bundle
```

`dist/ScaleNote.html`을 여세요. 파일을 한 개만 복사해도 됩니다. 계산에는 외부 스크립트, 폰트 또는 서버가 필요하지 않습니다. 기본 웹 버전도 파일 내용을 브라우저에서 처리합니다.

1. **점심 피크**는 30분 동안 15초마다 관측한 가상 시계열입니다. 첫 화면에서 두 정책의 부족 시간과 요청 CPU 차이를 확인하세요.
2. **수요와 상한**으로 바꾸고 09분 30초 근처의 주황 구간을 살펴보세요. 수요 1,036m에서 A의 상한은 1,000m이므로 이 구간의 부족량은 36m입니다. 방향키로 한 시점씩 움직이거나 아래 표의 시점을 선택할 수 있습니다.
3. 정책의 최소 수, 최대 수, 요청, 상한, 목표 활용률, 축소 안정화와 증감 기준을 편집합니다. 휴대폰에서는 **A · B 정책 설정 열기**를 누르세요. 준비 시간은 두 정책에 같이 적용됩니다.
4. **후보 비교하기**에서 허용할 부족 시간 안에서 요청량이 작은 정책을 살펴봅니다. 적용하려면 **B에 반영**을 누릅니다. 복사, 교환, 후보 적용, 가져오기와 초기화 직전의 설정은 **되돌리기**로 한 번 복원할 수 있습니다.
5. **결과 저장**에서 다시 편집할 JSON, 전체 시점 CSV, 예시 앱의 B안 YAML을 내려받을 수 있습니다. **보고서 인쇄**는 선택한 그래프와 두 정책, 지표와 시나리오 설명을 A4에 정리합니다.

이 저장소의 기존 실습인 최소 1개, 최대 5개, 요청 100m, 목표 50%를 A의 출발점으로 썼습니다. 원본에 CPU 상한은 없으므로 200m를 가정합니다. 준비 시간은 기본 30초입니다. 첫 예시에서는 A의 부족 시간이 75초, 요청 총량은 13.15 코어·분입니다. B는 0초와 22.2 코어·분입니다. 이 예시에서 부족 시간이 줄어드는 대신 요청 총량과 규모 변경 횟수가 늘어납니다.

## 내 데이터

```csv
second,demand_mcpu
0,80
15,125
30,400
45,215
```

- UTF-8 CSV, 최대 1 MiB, 두 열의 정수만 허용합니다. 0초부터 15초 간격으로 4~5,760개 시점(1분~24시간)을 입력하세요. 첫 행과 순서는 위와 같습니다. 시간 범위는 시작을 포함하고 끝을 제외합니다.
- `demand_mcpu`는 전체 워크로드의 CPU 수요 추정치입니다. 0~800,000m 범위이며 1,000m가 1코어입니다. 관측한 사용량은 이미 상한으로 제한된 값일 수 있습니다. 개별 Pod의 백분율이나 초당 요청 수를 넣지 마세요.
- 수요 CSV는 정책을 유지합니다. 비교 JSON은 정책과 수요, 준비 조건을 함께 바꿉니다. 가져오기 전 미리보기를 확인하세요. 예시 CSV로 내려받은 값은 가상의 수요입니다.
- 세션을 자동 저장하지 않습니다. JSON과 시점 CSV에는 입력 시계열이 들어갑니다. 민감한 운영 자료를 공유하기 전에 파일과 인쇄 내용을 확인하세요.

## 계산 방법

[Kubernetes의 HPA 계산 원리](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)를 바탕으로 15초 제어 주기, 10% 허용 범위, 개수 및 비율 제한을 사용합니다. 여러 소스의 지표, 계측 지연, 누락, Pod별 부하 편차와 실제 컨트롤러의 모든 세부 동작을 재현할 수는 없습니다.

- 각 시나리오는 최소 수만큼 이미 준비된 복제본에서 시작합니다. 시점별 처리량은 수요와 `준비 수 × CPU 상한` 중 작은 값입니다. 수요가 상한을 초과한 구간을 부족 시간으로 셉니다. 초과 수요는 다음 구간으로 이월하지 않습니다.
- 권고 수는 `ceil(처리량 / (요청 CPU × 목표 비율))`입니다. 목표 근처 ±10%는 유지하며, 준비 중인 복제본의 사용량은 확장 판단에서 0으로 보고 축소는 미룹니다. 최소·최대를 적용하고 축소 시 안정화 시간 내 최대 권고를 참조합니다.
- 한 번에 늘릴 수 있는 수는 현재 복제본 수와 확장 기준 중 큰 값입니다. 한 번에 줄일 수 있는 수는 축소 한도입니다. 다음 구간부터 새 목표로 계산하고, 이후 준비 시간이 지난 뒤 처리 용량에 포함합니다. 최대 복제본 수는 계산한 구간에서 측정합니다. 변경 횟수는 마지막 구간의 다음 결정까지 셉니다.
- 요청 CPU 총량은 `Σ(목표 수 × 복제본당 요청 m × 15초) / 60,000` 코어·분입니다. 청구액, 지연 시간, 실제 처리 성공률과 다를 수 있습니다.

후보 비교는 B의 최대 수, CPU 요청과 상한, 한 번의 증감 제한을 고정합니다. 최소 수는 1·2·3·4·6·8·12·16·24·32·48·64·80·100 및 최대 수 이내에서, 목표 활용률은 40·50·55·60·65·70·75·80·85%, 안정화는 0·60·120·300초에서 찾습니다. 세 항목의 현재 값도 후보에 넣습니다. 허용 시간 이내에서는 요청 총량, 부족 누적량, 변경 횟수 순으로 비교합니다. 모두 초과하면 부족 시간, 부족 누적량, 요청 총량, 변경 횟수 순으로 비교합니다. 동점은 기존 B와 가까운 설정을 우선합니다. 검색 범위와 수요에 따라 결과가 달라지며 자동으로 정책을 바꾸지 않습니다.

## 웹으로 실행

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --no-access-log
```

브라우저에서 `http://127.0.0.1:8080/`을 여세요. Docker에서도 실행할 수 있습니다.

```sh
docker build -t scale-note:1.0.0 .
docker run --rm --read-only --cap-drop=ALL --security-opt no-new-privileges -p 127.0.0.1:8080:8080 scale-note:1.0.0
```

| 조회 | 내용 |
| --- | --- |
| `GET /` | HTML. 명시적 `Accept: application/json`에서는 이전 실습의 인사 메시지와 버전 |
| `GET /readyz`, `GET /healthz` | 준비 및 생존 확인 |
| `GET /metrics` | 프로세스별 루트 요청 수와 시작 시각. 시나리오나 파일 이름은 제외 |

`k8s/`는 B의 초기 정책으로 만든 배포 예시입니다. 이전 실습의 NodePort와 범용 이미지를 예시 앱 전용 ClusterIP와 `scale-note:1.0.0`으로 바꿨습니다. `fastapi-deployment` 등 옛 리소스를 자동 변경하지 않습니다. 새 리소스 이름은 `scale-note`입니다. 대상 클러스터에서 이미지를 읽을 수 있어야 합니다. HPA에는 CPU Resource Metrics 제공자가 필요합니다. 환경 담당자와 별도 네임스페이스, 용량 및 이미지 출처를 검토하세요. 이름이 같은 서비스에 덮어쓰지 마세요. 생성된 YAML은 이 예시 앱 전용이고 입력 수요와 시뮬레이션 준비 시간은 명세에 포함되지 않습니다. 실제 노드와 트래픽의 별도 검증이 필요합니다.

## 명령줄과 검사

Node.js 22에서 실행합니다. `compare`는 새 폴더에 시나리오, 요약, 시점 CSV, 비교안 B의 YAML을 저장합니다. `summary.json`의 `lost`와 `requestMsec` 단위는 mCPU·초, `podSeconds`는 복제본·초, 시간은 초입니다. 입력을 생략하면 기본 예시를 사용합니다.

```sh
node cli.mjs compare trial
node cli.mjs compare from-file demand.csv
node cli.mjs manifests review trial/scenario.json
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
npm test
npm ci
npx playwright install chromium firefox webkit
npm run browser
ENGINE=firefox npm run browser
ENGINE=webkit npm run browser
```

브라우저 검사 전에 `python -m app.bundle`을 실행하세요. 설치된 Chrome에서는 `PLAYWRIGHT_CHANNEL=chrome npm run browser`, 실행 중인 웹 버전에는 `SCALENOTE_URL=http://127.0.0.1:8080/ npm run browser`를 사용합니다.

1.0 검증에서는 JavaScript 계산과 CSV, 명령줄, 120개 임의 시나리오 28,800시점 대조, Python 호스트와 YAML 재해석을 검사했습니다. 명세는 별도 Kubernetes 1.37 API 서버에서 엄격한 사전 검증을 통과했습니다. 실제 HPA 컨트롤러를 운영 환경에서 실행한 실험과는 구분하세요.

## 단일 파일 확인

`portable` 폴더에서 `sha256sum -c SHA256SUMS.txt`를 실행합니다. macOS에서는 `shasum -a 256 -c SHA256SUMS.txt`를 사용할 수 있습니다. Windows PowerShell에서는 `Get-FileHash .\ScaleNote.html -Algorithm SHA256`의 결과를 대조하세요.

소스를 바꿨다면 위의 개발 환경을 준비한 뒤 저장소 루트에서 `python3 -m app.bundle`로 다시 만드세요. 새 `dist/ScaleNote.html`을 점검한 다음 배포용 파일과 체크섬을 함께 갱신합니다.
