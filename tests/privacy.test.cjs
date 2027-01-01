const assert = require('node:assert/strict');
const test = require('node:test');
const {read, clean} = require('../scripts/site');

const html = read('privacy/index.html');
const reports = html.match(/<section aria-labelledby="ai-game-reports">([\s\S]*?)<\/section>/)?.[1] || '';
const reportRetention = clean(html.match(/<p><a href="#ai-game-reports">AI game reports<\/a>[\s\S]*?<\/p>/)?.[0] || '');

test('the Android privacy URL leads to static report guidance and an email contact', () => {
    assert.match(html, /rel="canonical" href="https:\/\/gamesp\.xyz\/privacy\/"/);
    assert.match(html, /href="#ai-game-reports"[\s\S]*id="ai-game-reports"/);
    assert.ok(reports, 'Include the report notice in the page without requiring a script');
    assert.match(reports, /href="#privacy-contact"/);
    const contact = html.split('id="privacy-contact"')[1];
    const email = html.match(/href="mailto:[^"]+"/)?.[0];
    assert.ok(email && contact?.includes(email), 'Use the same email as the privacy controller');
});

test('players can see what is sent, who sees it and how to request deletion', () => {
    const notice = clean(reports);
    for (const topic of [/Report game/, /public AI game/i, /sign in [^.]*private draft/i, /reports stay private/i,
        /public rating/i, /reason/i, /optional note/i, /leave out personal information/i,
        /version/i, /account ID/i, /IP address/i, /authorized reviewers/i, /request deletion/i,
        /deleting your account does not automatically delete a report/i]) {
        assert.match(notice, topic);
    }
});

test('report expiry starts at receipt and has separate counter and backup schedules', () => {
    const notice = clean(reports);
    assert.match(notice, /reports expire 30 days after we receive them/i);
    assert.match(notice, /separate request/i);
    assert.match(reports, /href="#data-retention"/);
    assert.match(reportRetention, /30 days after we receive the report/i);
    for (const section of [notice, reportRetention]) {
        assert.match(section, /counters [^.]*expire at the end of each hour/i);
        assert.match(section, /backups follow a separate 14-day cycle/i);
    }
});

test('the hourly expiry covers abuse counters separately from network request logs', () => {
    for (const section of [clean(reports), reportRetention]) {
        const logNotice = section.split('.').find(sentence => sentence.includes('Google Cloud')) || '';
        assert.match(logNotice, /network/i);
        assert.match(logNotice, /standard request logs/i);
        assert.doesNotMatch(logNotice, /\b(hourly|daily|weekly|monthly)\b|\d+[- ](minute|hour|day|week|month|year)/i);
        assert.match(section, /hourly expiry applies only to (the |these )?(abuse )?counters/i);
    }
});

test('retention distinguishes AI game reports from leaderboard name reports', () => {
    assert.match(reports, /href="#guest-leaderboards">Report a name<\/a>/);
    assert.match(html, /id="guest-leaderboards"[\s\S]*Report a name/);
    const retention = html.split('id="data-retention"')[1]?.split(/<h[2-4]\b/)[0] || '';
    assert.match(retention, /href="#ai-game-reports"/);
    assert.match(clean(retention), /Leaderboard name reports [^.]*up to 30 days/);
});
