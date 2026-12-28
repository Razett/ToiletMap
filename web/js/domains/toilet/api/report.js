import { post } from '../../../core/http.js';
import { report } from './endpoints.js';
import { reportBody, reportTarget, inboxQuery, fromReport, toPlace } from './mapper.js';

// 신고 처리 중 이미 삭제된 장소나 처리된 신고를 다시 열면 안내 문구를 표시한다.
async function request(path, body, signal) {
    try {
        return await post(path, body, signal);
    } catch (error) {
        if (error.status === 404) throw Error('이미 처리된 신고이거나 삭제된 장소입니다.');
        throw error;
    }
}

export const reportCount = signal => request(report.count, {}, signal);
export const pendingReport = recordId => request(report.pending, reportTarget(recordId));
export const resolveReport = (id, recordId) => request(report.resolve, reportTarget(recordId, id));

export async function submitReport(recordId, message) {
    try {
        await request(report.submit, reportBody(recordId, message));
        return '신고가 접수됐습니다.';
    } catch (error) {
        if (error.status === 409) return '이미 신고한 화장실입니다. 처리 후 다시 신고할 수 있습니다.';
        throw error;
    }
}

export async function reportInbox(page) {
    const items = await request(report.inbox + '?' + inboxQuery(page), {});
    return { items: items.map(fromReport), hasMore: items.length >= 20 };
}

export async function reportEntry({ id, recordId }) {
    const dto = await request(report.entry, reportTarget(recordId, id));
    return dto && toPlace(dto, false);
}
