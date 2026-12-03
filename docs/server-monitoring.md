# 서버 상태 페이지

`https://yogapian.vercel.app/monitor`는 회원 앱과 별도로 로드되는 관리자 페이지다. Supabase에 기록을 쓰지 않으며, DB 장애 중에도 GitHub에 저장한 기록을 읽는다. Vercel 자체가 중단된 경우에는 GitHub Actions 실행 이력에서 확인한다.

## 최초 설정

Vercel 프로젝트 Settings → Environment Variables → Production에 다음 값을 등록하고 재배포한다. 비밀번호와 토큰은 채팅이나 저장소에 넣지 않는다.

- `MONITOR_PASSWORD`: 회원 PIN과 다른 무작위 비밀번호, 16~256자. 로그인은 8시간 유지되고 비밀번호 변경 시 기존 세션이 무효화된다.
- `MONITOR_GITHUB_TOKEN`: GitHub fine-grained token. `yogapian/yogapian` 저장소만 선택하고 Repository permissions의 Actions를 Read-only로 설정한다. 기록 읽기에만 사용한다. 워크플로의 내장 GitHub 토큰만 오래된 중복 artifact 정리를 위해 Actions 쓰기 권한을 사용한다.
- 기존 `RECOVERY_SECRET`: Vercel과 GitHub Actions Secrets에 같은 값을 유지한다. 기록 암호화에도 사용하므로 임의로 바꾸면 기존 기록을 읽을 수 없다. 교체 시 기존 키로 기록을 내보낸 뒤 별도 이관해야 한다.
- 기존 `SUPABASE_MANAGEMENT_TOKEN`: 프로젝트 상태, metrics, logs 읽기에 사용한다. 권한 부족 시 해당 지표만 미수집으로 표시된다. 재부팅 권한은 사용하지 않는다.

배포 후 GitHub Actions → Yoga app health monitoring → Run workflow를 한 번 실행하고 `/monitor`에 로그인하여 첫 기록을 확인한다. 환경변수는 서버에서만 읽으며 `VITE_` 접두사를 사용하지 않는다.

## 수집과 보존

- GitHub Actions에 5분 간격 실행을 예약한다. 실제 실행은 지연·누락될 수 있다. 15분 넘게 기록이 없으면 정상으로 표시하지 않고 감시 지연을 알린다. 기존 UptimeRobot 이메일 감시는 계속 필요하다.
- 사이트 HTML 응답, `/api/health` DB 응답과 소요시간, Supabase 상태, 제공되는 RAM/Swap/CPU/I/O 대기/연결 지표를 기록한다.
- 최근 15분의 Postgres 오류에서 시간과 오류 분류만 최대 20개 저장한다. SQL, 회원 정보, 요청 헤더, 토큰은 저장하지 않는다. 원본 로그 전체를 보존하는 도구는 아니다.
- 상세 표본은 최근 7일(최대 2,100개), 장애 요약은 최근 90일(최대 300건) 보관한다. 누적 파일을 매 실행마다 갱신하며 완전한 누적 파일은 최신 3개만 남기며 개별 GitHub artifact 보존기간은 30일이다. 이전 이력을 읽지 못했을 때 남기는 별도 표본은 7일 보관한다. 30일 이상 수집이 멈추면 마지막 파일도 만료될 수 있다.
- 공개 저장소이므로 artifact 내용은 AES-256-GCM으로 암호화한다. 이전 기록을 읽지 못하면 덮어쓰지 않고 별도 암호화 sample을 남기며 실행 실패로 표시한다.
- Disk I/O 잔여 예산은 수집 API에서 보장되지 않아 Supabase 대시보드에서 직접 확인한다. 없는 값은 0으로 채우지 않는다.
- CPU 지표는 두 표본 사이 평균이다. 재부팅으로 누적값이 감소하거나 관측 간격이 15분을 넘으면 계산하지 않는다.

## 장애 발생 시

1. 기존 이메일을 확인하고 `/monitor`에서 최근 기록 시각과 장애 상세를 확인한다.
2. 필요하면 Supabase에서 직접 재부팅한다. 이 페이지와 워크플로는 재부팅하지 않는다. `/api/recovery`의 restart 요청도 차단한다.
3. GitHub Run workflow의 `manual_restart_at`에 `2026-12-03T08:09:00+09:00`처럼 시간대를 포함해 입력하면 수동 재부팅 시각을 기록할 수 있다. 실제 재부팅 요청이 아니다.
4. 장애 상세의 진단 자료를 다운로드한다. 장애 전후 30분 표본과 오류 분류를 비교하되, 관측 시각을 정확한 장애 시작·종료 시각으로 단정하지 않는다.

## 검증

`node --test tests/monitor.test.mjs tests/recovery.test.mjs` 및 `npm run build`.
테스트는 가짜 응답만 사용하며 운영 회원·예약·매출 데이터를 변경하지 않는다.
