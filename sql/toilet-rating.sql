-- 기존 INT 점수(1~5)를 사용하던 DB에서 새 버전 배포 전 한 번만 실행.
-- 새 버전의 0.5점도 5로 저장되므로 새 데이터 등록 이후 재실행 금지.
UPDATE place_toilet SET score = score * 10 WHERE score BETWEEN 1 AND 5;
