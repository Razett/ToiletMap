import { $ } from '../../core/common.js';
import { bindSheetDismiss } from '../../core/sheet.js';
import { loadPlaces, createPlace, updatePlace, deletePlace } from './api/place.js';
import {
    reportCount, submitReport, reportEntry, reportInbox, pendingReport, resolveReport,
} from './api/report.js';
import { labels, renderCard, markerLabel, markerAddress, markerIcon, appendClusterInfo } from './card.js';

export function createToiletDomain({
    element, notify, closeActions, attachSwipe, reloadCurrent, updateSaved, showCreated,
}) {
    $('#edit').onclick = () => location.assign('/update');
    const admin = document.body.dataset.admin;
    const bell = $('#alerts'), reports = $('#reports'), reportForm = $('#report-form');
    const inbox = $('#inbox'), moreReports = $('#more-reports'), reportError = $('#reports [role=alert]');
    let reportId, reviewRecordId, reportPage, reportBusy = false;
    let countTimer, countRequest;
    async function refreshCount() {
        if (!bell || admin === 'false') return;
        clearTimeout(countTimer);
        countRequest?.abort();
        if (document.hidden) return;
        const request = new AbortController();
        countRequest = request;
        if (admin === 'true') bell.hidden = false;
        const badge = bell.querySelector('span');
        try {
            const count = await reportCount(request.signal);
            if (request.signal.aborted) return;
            bell.hidden = false;
            badge.hidden = !count;
            badge.textContent = count > 99 ? '99+' : count;
            bell.setAttribute('aria-label', '미처리 신고 ' + count + '건');
        } catch {
            // 신고 건수 조회가 잠시 실패해도 마지막으로 확인한 숫자를 유지한다.
        } finally {
            if (countRequest === request) {
                countRequest = null;
                if (!document.hidden && (admin === 'true' || !bell.hidden))
                    countTimer = setTimeout(refreshCount, 15000);
            }
        }
    }
    const closeReports = $('#close-reports'), submitReportButton = $('#reports .primary');
    function setReportMode(writing) {
        reportForm.hidden = submitReportButton.hidden = !writing;
        moreReports.hidden = true;
        $('#reports-title').textContent = writing ? '화장실 정보 신고' : '신고 내역';
    }
    async function reportAction(action) {
        if (reportBusy) return;
        reportBusy = true;
        reportError.textContent = '';
        closeReports.disabled = moreReports.disabled = submitReportButton.disabled = true;
        try {
            await action();
        } catch (error) {
            reportError.textContent = error.message;
        } finally {
            reportBusy = false;
            closeReports.disabled = moreReports.disabled = submitReportButton.disabled = false;
        }
    }
    function openReport(place, data, markPending) {
        closeActions();
        reportForm.reset();
        setReportMode(true);
        reportError.textContent = '';
        $('#report-place').textContent = place.title;
        // 정정 신고 · 선택한 화장실과 신고 내용을 전송한다.
        reportForm.onsubmit = (event) => {
            event.preventDefault();
            reportAction(async () => {
                const message = reportForm.elements.message.value.trim();
                if (!message) throw Error('신고 내용을 입력해 주세요.');
                const feedback = await submitReport(data.id, message);
                markPending(true);
                reports.close();
                notify(feedback);
            });
        };
        reports.showModal();
        reportForm.querySelector('.modal-body').scrollTop = 0;
    }
    function reportTime(timestamp, full = false) {
        const date = new Date(timestamp);
        const today = date.toDateString() === new Date().toDateString();
        const options = full ? { dateStyle: 'medium', timeStyle: 'short' }
            : today ? { hour: '2-digit', minute: '2-digit', hour12: false }
            : { month: 'numeric', day: 'numeric' };
        return date.toLocaleString('ko-KR', options);
    }
    function alertRow(alert) {
        const row = element('button', '', 'sheet-card report-row');
        row.type = 'button';
        row.setAttribute('aria-haspopup', 'dialog');
        row.dataset.id = alert.id;
        const floor = alert.floor == null ? '' : (alert.floor < 0 ? '지하 ' : '') + Math.abs(alert.floor) + '층';
        const title = element('span', '', 'report-heading');
        title.append(element('strong', alert.title || '삭제된 장소'));
        if (floor) title.append(element('span', floor));
        const time = element('time', reportTime(alert.createdAt));
        time.dateTime = new Date(alert.createdAt).toISOString();
        time.title = reportTime(alert.createdAt, true);
        const name = alert.reporterName?.trim();
        const username = alert.reporterUsername?.trim();
        const reporter = name && username ? name + ' (' + username + ')' : name || username || '정보 없음';
        row.append(title, time, element('span', '신고자 · ' + reporter, 'report-author'));
        // 신고 내역 선택 · 관리자가 신고 대상 화장실을 확인하고 수정할 수 있도록 편집창을 연다.
        row.onclick = () => reportAction(async () => {
            const entry = alert.title == null ? null : await reportEntry(alert);
            edit(entry?.place || { title: '삭제된 장소', roadAddress: '' }, entry?.data, alert);
        });
        return row;
    }
    function showEmptyInbox() {
        inbox.replaceChildren(element('p', '미처리 신고가 없습니다.', 'report-empty'));
    }
    function finishReview() {
        const row = inbox.querySelector('[data-id="' + reportId + '"]');
        const next = row?.nextElementSibling || row?.previousElementSibling;
        editor.close();
        row?.remove();
        refreshCount();
        if (!moreReports.hidden) {
            // 처리한 신고가 빠지면 이후 페이지의 항목이 한 칸씩 당겨진다.
            reportAction(() => loadReports(0));
        } else if (!inbox.childElementCount) {
            showEmptyInbox();
        }
        (next || closeReports).focus({ preventScroll: true });
    }
    async function loadReports(page) {
        const { items, hasMore } = await reportInbox(page);
        if (!page) inbox.replaceChildren();
        inbox.append(...items.map(alertRow));
        if (!inbox.childElementCount) showEmptyInbox();
        moreReports.hidden = !hasMore;
        reportPage = page;
    }
    if (bell && admin !== 'false') {
        document.addEventListener('visibilitychange', refreshCount);
        window.addEventListener('online', refreshCount);
        refreshCount();
        // 알림 버튼을 누르면 관리자의 미처리 신고 목록을 연다.
        bell.onclick = () => {
            closeActions();
            inbox.replaceChildren();
            setReportMode(false);
            reports.showModal();
            inbox.scrollTop = 0;
            refreshCount();
            reportAction(() => loadReports(0));
        };
        moreReports.onclick = () => reportAction(() => loadReports(reportPage + 1));
    }

    const form = $('#add'),
        editor = $('#editor');
    bindSheetDismiss(editor);
    bindSheetDismiss(reports);
    let current, editing;
    // 목록 스와이프 · 수정 권한이 있으면 수정·삭제 버튼을, 일반 사용자에게는 신고 버튼을 추가한다.
    function attachActions(row, content, place, data) {
        if (!data.editable && admin !== 'false') return;
        const actions = element('div', '', 'row-actions');
        const modify = element('button', '수정'),
            remove = element('button', '삭제', 'action-danger');
        for (const [button, path] of [
            [modify, 'M14 5l5 5M4 15 15.5 3.5a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1Z'],
            [remove, 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7'],
        ]) {
            button.insertAdjacentHTML(
                'afterbegin',
                `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`
            );
        }
        if (data.editable) actions.append(modify, remove);
        let renderReport, statusTimer, statusVersion = 0;
        if (admin === 'false') {
            const report = element('button', '');
            report.className = 'report-action action-danger';
            report.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg><span></span>';
            renderReport = (pending) => {
                data.reportPending = report.disabled = pending;
                report.querySelector('span').textContent = pending ? '신고 완료' : '신고';
                report.querySelector('path').setAttribute('d', pending
                    ? 'M4 12l5 5L20 6'
                    : 'M5 21V4q4-2 7 0t8 0v10q-5 2-8 0t-7 0');
            };
            renderReport(!!data.reportPending);
            report.onclick = () => openReport(place, data, renderReport);
            actions.append(report);
        }
        async function refreshPending(version) {
            if (version !== statusVersion || !data.reportPending) return;
            try {
                const pending = await pendingReport(data.id);
                if (version !== statusVersion) return;
                renderReport(pending);
            } catch {
                // 조회에 실패하면 다음 확인까지 기존 신고 상태를 유지한다.
            }
            if (version === statusVersion && data.reportPending)
                statusTimer = setTimeout(() => refreshPending(version), 15000);
        }
        modify.onclick = () => {
            closeActions();
            edit(place, data);
        };
        // 목록에서 삭제를 누르면 확인 후 저장된 화장실을 삭제한다.
        remove.onclick = async () => {
            if (!confirm(place.title + ' 화장실 정보를 삭제하시겠습니까?')) return;
            remove.disabled = modify.disabled = true;
            try {
                await deletePlace(data.id);
                await reloadCurrent();
                refreshCount();
                notify('화장실 정보를 삭제했습니다.');
            } catch (error) {
                notify(error.message);
            } finally {
                remove.disabled = modify.disabled = false;
            }
        };
        // 목록 스와이프 · 신고 완료 버튼이 드러나면 처리 여부를 다시 확인하고 닫히면 예약한 조회를 취소한다.
        attachSwipe(row, content, actions, (show) => {
            clearTimeout(statusTimer);
            statusVersion++;
            if (show && renderReport && data.reportPending) refreshPending(statusVersion);
        });
        return (saved) => renderReport?.(!!saved.reportPending);
    }
    const floorInput = form.elements.floor;
    const floorDown = $('#floor-down'), floorUp = $('#floor-up');
    function syncFloor() {
        floorDown.disabled = floorInput.valueAsNumber <= Number(floorInput.min);
        floorUp.disabled = floorInput.valueAsNumber >= Number(floorInput.max);
    }
    function stepFloor(direction) {
        if (direction > 0) floorInput.stepUp();
        else floorInput.stepDown();
        // 지상 1층에서 한 층 내려가면 0층을 건너뛰고 지하 1층으로 이동한다.
        if (floorInput.valueAsNumber === 0) floorInput.value = direction;
        syncFloor();
    }
    floorDown.onclick = () => stepFloor(-1);
    floorUp.onclick = () => stepFloor(1);
    floorInput.oninput = syncFloor;
    floorInput.onkeydown = (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        stepFloor(event.key === 'ArrowUp' ? 1 : -1);
    };
    // 별점 슬라이더를 움직이면 점수와 별의 채움 정도를 함께 갱신한다.
    function paintRating() {
        const value = Number(form.elements.score.value);
        const label = value ? value.toFixed(1) + '점' : '미평가';
        $('.star-slider').style.setProperty('--fill', value * 20 + '%');
        $('#rating-value').textContent = label;
        form.elements.score.setAttribute('aria-valuetext', label);
    }
    form.elements.score.oninput = paintRating;
    const passwordDrafts = new Map();
    function needsKey(key) {
        return form.querySelector('input[name="' + key + 'NeedKey"][value="true"]').checked;
    }
    function sync() {
        $('#woman').hidden = $('#woman').disabled = form.elements.same.checked;
        for (const key of ['man', 'woman']) {
            const input = form.elements[key + 'PW'];
            const locked = needsKey(key);
            if (locked && !passwordDrafts.has(key)) {
                passwordDrafts.set(key, input.value);
                input.value = '';
            } else if (!locked && passwordDrafts.has(key)) {
                input.value = passwordDrafts.get(key);
                passwordDrafts.delete(key);
            }
            input.placeholder = locked ? '열쇠 필요' : '비밀번호';
            input.disabled = locked;
        }
    }
    // 검색 결과에서 열면 등록 폼을, 저장된 장소에서 열면 기존 값이 채워진 수정 폼을 보여 준다.
    function edit(place, entry = null, alert = null) {
        reportId = alert?.id;
        reviewRecordId = alert?.recordId;
        $('#report-note').hidden = !alert;
        $('#report-note p').textContent = alert?.message || '';
        $('#report-note time').textContent = alert ? reportTime(alert.createdAt, true) : '';
        $('#dismiss-report').hidden = !alert;
        form.classList.toggle('deleted-place', !!alert && !entry);
        current = place;
        passwordDrafts.clear();
        form.reset();
        editing = entry?.id;
        $('#title').hidden = !alert;
        editor.setAttribute('aria-labelledby', alert ? 'title place' : 'place');
        $('#add .primary').textContent = alert ? '수정 반영' : editing ? '수정하기' : '저장하기';
        if (entry) {
            for (const key of ['memo', 'floor']) form.elements[key].value = entry[key] ?? '';
            for (const key of ['man', 'woman']) {
                const access = entry.access[key];
                form.elements[key + 'PW'].value = access.password ?? '';
                form.querySelector(`input[name="${key}NeedKey"][value="${!!access.needsKey}"]`).checked = true;
            }
            form.elements.paperAvailable.checked = !!entry.hasPaper;
            form.elements.score.value = entry.rating || 0;
            const { man, woman } = entry.access;
            form.elements.same.checked = man.needsKey === woman.needsKey && man.password === woman.password;
        }
        syncFloor();
        paintRating();
        sync();
        $('#place').textContent = place.title;
        $('#address').textContent = place.roadAddress;
        $('#add [role=alert]').textContent = '';
        editor.showModal();
        form.querySelector('.modal-body').scrollTop = 0;
    }
    const dismissReport = $('#dismiss-report');
    function setSaving(busy) {
        dismissReport.disabled = $('#add .primary').disabled = $('#close').disabled = busy;
    }
    // 관리자가 수정 없이 신고를 처리하는 경우를 다룬다.
    dismissReport.onclick = async () => {
        if (!reportId || dismissReport.disabled) return;
        setSaving(true);
        try {
            await resolveReport(reportId, reviewRecordId);
            finishReview();
        } catch (error) {
            $('#add [role=alert]').textContent = error.message;
        } finally {
            setSaving(false);
        }
    };
    // 편집창 선택 컨트롤 · 탭과 키보드는 기본 동작을 유지하고 가로로 끌 때만 손을 떼는 순간 선택을 확정한다.
    function enableControlDrag(track) {
        const inputs = track.querySelectorAll('input');
        const segmented = inputs.length === 2;
        let pull, releaseTimer, suppressClick = false;
        function engage() {
            clearTimeout(releaseTimer);
            track.classList.add('engaged');
        }
        function settleControl() {
            engage();
            const duration = document.documentElement.hasAttribute('data-glass') ? 320 : 190;
            releaseTimer = setTimeout(() => track.classList.remove('engaged'), duration);
        }
        // 키보드나 라벨을 눌러 선택한 경우에도 전환 효과를 적용한다.
        track.addEventListener('change', settleControl);
        function clearPull() {
            pull = null;
            track.classList.remove('dragging');
            track.style.removeProperty('--drag-x');
        }
        track.addEventListener('pointerdown', (event) => {
            if (!event.isPrimary || event.button !== 0 || pull) return;
            suppressClick = false;
            if (inputs[0].matches(':disabled')) return;
            engage();
            const travel = segmented ? inputs[0].offsetWidth : parseFloat(getComputedStyle(track).getPropertyValue('--travel'));
            const right = inputs[inputs.length - 1].checked;
            pull = {
                id: event.pointerId, x: event.clientX, y: event.clientY, travel,
                start: right ? travel : 0, dragging: false,
                gain: !segmented && event.pointerType === 'touch' ? 1.5 : 1,
            };
            // 탭이 라디오 버튼이나 라벨까지 전달되도록 처음 누른 요소에서 포인터를 추적한다.
            event.target.setPointerCapture(event.pointerId);
        });
        track.addEventListener('pointermove', (event) => {
            if (event.pointerId !== pull?.id) return;
            const delta = event.clientX - pull.x;
            if (!pull.dragging) {
                if (Math.abs(delta) < (segmented ? 4 : 5) || Math.abs(delta) < Math.abs(event.clientY - pull.y)) return;
                pull.dragging = true;
                track.classList.add('dragging');
            }
            const x = Math.max(0, Math.min(pull.travel, pull.start + delta * pull.gain));
            track.style.setProperty('--drag-x', x + 'px');
        });
        track.addEventListener('pointerup', (event) => {
            if (event.pointerId !== pull?.id) return;
            const { dragging, start, x, travel, gain } = pull;
            clearPull();
            settleControl();
            if (!dragging) return;
            const right = start + (event.clientX - x) * gain >= travel / 2;
            const target = inputs[segmented && right ? 1 : 0];
            if (segmented ? !target.checked : target.checked !== right) target.click();
            suppressClick = true;
        });
        track.addEventListener('click', (event) => {
            if (suppressClick && event.detail > 0) {
                event.preventDefault();
                suppressClick = false;
            }
        });
        function cancel(event) {
            if (event.pointerId !== pull?.id) return;
            clearPull();
            track.classList.remove('engaged');
        }
        track.addEventListener('pointercancel', cancel);
        track.addEventListener('lostpointercapture', cancel);
    }
    form.querySelectorAll('.switch-track, .access-segments').forEach(enableControlDrag);
    form.onchange = sync;
    // 화장실 저장 · 신규 등록과 기존 정보 수정을 구분하고 저장 결과를 목록과 지도에 반영한다.
    form.onsubmit = async (e) => {
        e.preventDefault();
        const button = $('#add .primary');
        if (button.disabled || (reportId && !editing)) return;
        const { latitude, longitude } = current;
        const data = {
            place: current,
            access: {},
            floor: form.elements.floor.value || null,
            rating: Number(form.elements.score.value) || null,
            memo: form.elements.memo.value,
            hasPaper: form.elements.paperAvailable.checked,
        };
        for (const key of ['man', 'woman']) {
            const source = form.elements.same.checked ? 'man' : key;
            const locked = needsKey(source);
            data.access[key] = { needsKey: locked, password: locked ? '' : form.elements[source + 'PW'].value };
        }
        setSaving(true);
        try {
            if (editing) {
                const id = String(editing);
                const saved = await updatePlace(data, id, reportId);
                await updateSaved(id, saved);
                if (reportId) finishReview();
                else editor.close();
                if (
                    (saved.memo || '') !== data.memo ||
                    Number(saved.rating) !== Number(data.rating) ||
                    saved.floor !== (data.floor === null ? null : Number(data.floor)) ||
                    ['man', 'woman'].some(
                        (key) =>
                            saved.access[key].needsKey !== data.access[key].needsKey ||
                            (saved.access[key].password || '') !== data.access[key].password
                    )
                ) {
                    notify('저장된 값이 입력과 다릅니다. 수정 내용을 확인해 주세요.');
                } else notify(reportId ? '수정하고 신고를 처리했습니다.' : '화장실 정보를 수정했습니다.');
                return;
            }
            await createPlace(data);
            editor.close();
            showCreated({ lat: +latitude, lng: +longitude });
            notify('화장실을 저장했습니다.');
        } catch (error) {
            $('#add [role=alert]').textContent = error.message;
        } finally {
            setSaving(false);
        }
    };

    return {
        labels, filterSelector: '#toilet-filter', defaultFilter: 'ALL',
        loadPlaces, renderCard, markerLabel, markerAddress, markerIcon, appendClusterInfo,
        edit, attachActions,
    };
}
