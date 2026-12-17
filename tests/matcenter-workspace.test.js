'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../matcenter/35-workspace-model.js');
const root = path.join(__dirname, '..', 'matcenter');
const legacy = { number: 12, numberText: '12', grade: 'grade-9', sourceSheet: '2025-2026',
    description: 'Найдите радиусы окружностей. Даны две окружности.', hint: 'Есть ещё 112 вариантов.', status: 'Н' };
assert.equal(model.series(legacy), null);
assert.equal(model.subject(legacy),'Г');
assert.equal(model.subject({...legacy,description:'Найдите предел последовательности.'}),'МатАн');
assert.equal(model.subject({...legacy,description:'В каждой клетке таблицы стоит число.'}),'К');
assert.equal(model.subject({...legacy,number:22,grade:'grade-10',taskId:'g10-2026-t022'}),'КГ');
assert.equal(model.subject({...legacy,number:22,grade:'grade-10',taskId:'g10-2027-t022'}),'Г');
assert.equal(model.subject({...legacy,number:277,grade:'grade-10',taskId:'g10-2026-t277'}),'МатАн');
assert.equal(model.subject({...legacy,number:8.5}),'');
assert.deepEqual(model.seriesList([legacy], 'grade-9'), []);
assert.equal(model.initialGrade(null, null), 'grade-10');
assert.equal(model.initialGrade(null, '9'), 'grade-9');
assert.equal(model.initialGrade('grade-summer-9-10', '10'), 'grade-summer-9-10');
assert.equal(model.initialGrade('grade-camp-2026', '10'), 'grade-camp-2026');
assert.equal(model.date('31.02.2026'), '');
assert.equal(model.date('26.09.2026'), '2026-09-26');
const future = { ...legacy, grade: 'grade-10', seriesId: '2026-01', seriesTitle: 'Геометрия', seriesDate: '26.09.2026', academicYear: '2026/2027' };
assert.deepEqual(model.series(future), { id: '2026-01', title: 'Геометрия', date: '2026-09-26', year: '2026/2027' });
const next = { ...future, seriesId: '2026-02', seriesDate: '30.09.2026' };
assert.notEqual(model.identity(future), model.identity(next));
assert.notEqual(model.identity(future), model.identity({ ...future, _endpointIdx: 1 }));
assert.equal(model.seriesList([legacy, future, next], 'grade-10')[0].id, '2026-02');
const undated = [2, 12, 4, 10].map(n => ({ ...future, seriesId: 'series-' + n, seriesTitle: 'Серия ' + n, seriesDate: '' }));
assert.deepEqual(model.seriesList(undated, 'grade-10').map(s => s.title), ['Серия 12', 'Серия 10', 'Серия 4', 'Серия 2']);
assert.equal(model.seriesList([...undated, { ...undated[0], seriesId: 'next-year', academicYear: '2027/2028' }], 'grade-10')[0].id, 'next-year');
assert.deepEqual(model.seriesList([future, { ...next, seriesTitle: 'Серия 1' }], 'grade-10').map(s => s.id), ['2026-02', '2026-01'], 'dates take precedence over titles within one year');
assert.equal(model.series({ ...future, seriesId: '../bad' }), null);
const explicit = {...future,taskId:'g10-2026-t012'};
assert.deepEqual(model.parts({...explicit,parts:'["a","b","a"]'}), ['a','b']);
assert.deepEqual(model.parts({...explicit,academicYear:'2025/2026',parts:['a','b']}), []);
assert.deepEqual(model.parts({...explicit,academicYear:'2027/2028',parts:['a','b']}), ['a','b']);
assert.deepEqual(model.parts({...explicit,academicYear:'2026/2028',parts:['a','b']}), []);
assert.deepEqual(model.parts({...explicit,parts:['a','<img>','b','../bad']}), ['a','b']);
assert.deepEqual(model.parts({...future,parts:['a','b']}), [],'parts require a stable explicit task ID');
for (const q of ['12', '№ 12', '#12', 'задача 12', 'окружность', 'РАДИУС', '"две окружности"']) assert.equal(model.matches(legacy, q), true, q);
for (const q of ['112', '1', '"окружности две"', 'треугольник']) assert.equal(model.matches(legacy, q), false, q);
assert.equal(model.matches({ ...legacy, description: 'Ёлка' }, 'елка'), true);
for (const q of ['11–12','15—12','№ 12 - № 17','1,12,15','3, 10−14, #72','0-99999999999']) {
    assert.equal(model.matches(legacy, q), true, q);
}
for (const q of ['1–11, 13', '112, 213','12–15abc','10, 112–120']) {
    assert.equal(model.matches(legacy, q), false, q);
}
assert.equal(model.matches({ number:12.5 }, '12.5'), true);
assert.equal(model.matches({ number:12.5 }, '12-13'), false);
for (const q of ['250–270','№№ 250–270','с 250 по 270','задачи 250-270','270 — 250']) {
    assert.deepEqual([249,250,263,270,271].filter(number => model.matches({number},q)), [250,263,270], q);
}
assert.deepEqual(model.parseQuery('  Г  Окружность '), {subject:'Г', text:'окружность'});
assert.deepEqual(model.parseQuery('матан ПРЕДЕЛ'), {subject:'МатАн', text:'предел'});
assert.deepEqual(model.parseQuery('к прямой'), {subject:'', text:'к прямой'});
assert.deepEqual(model.parseQuery('№ 284'), {subject:'', text:'№ 284'});
legacy.description = 'Изменённое условие';
assert.equal(model.matches(legacy, 'окружность'), false, 'search index updates with content');

const sandbox = { MatcenterWorkspaceModel: model, window: {}, currentGrade: 'grade-10', DEFAULT_GRADE: 'grade-10',
    GRADE_SECTIONS: ['grade-9','grade-10','grade-11','grade-summer-9-10','grade-summer-10-11'].map(id => ({id})),
    console, personalSolvedMap: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, '30-data.js'), 'utf8'), sandbox);
assert.equal(sandbox.normalizeMatcenterGrade('', 0), 'grade-9', 'UI default must not reclassify legacy data');
vm.runInContext(fs.readFileSync(path.join(root, '40-personal-progress.js'), 'utf8'), sandbox);
assert.equal(sandbox.getSolvedTaskKey(legacy), 'grade-9__12');
const camp = { ...future, grade: 'grade-camp-2026', taskId: 'camp-2026-t012', seriesId: 'camp-2026-add-01', _endpointIdx: 2 };
assert.notEqual(sandbox.getSolvedTaskKey(camp), sandbox.getSolvedTaskKey(legacy));
assert.notEqual(sandbox.getSolvedTaskKey(camp), sandbox.getSolvedTaskKey(future));
const keys = [sandbox.getSolvedTaskKey(future), sandbox.getSolvedTaskKey(next)];
assert.notEqual(keys[0], keys[1]);
keys.forEach(key => assert.doesNotMatch(key, /[.#$\[\]/]/));
const partTask = {...future,taskId:'g10-2026-t050',parts:['a','b','c']};
const partKeys = model.parts(partTask).map(part=>sandbox.getSolvedTaskPartKey(partTask,part));
assert.equal(new Set(partKeys).size,3);
partKeys.forEach(key=>assert.doesNotMatch(key, /[.#$\[\]/]/));
sandbox.personalSolvedMap[partKeys[0]] = {solved:true};
assert.equal(sandbox.isTaskPersonallySolved(partTask),false);
assert.equal(sandbox.getPersonalTaskSolvedFraction(partTask),1/3);
assert.equal(sandbox.formatPersonalSolvedCount(1/3),'0,33');
assert.equal(sandbox.formatPersonalSolvedCount([partTask,partTask,partTask].reduce((sum,task)=>sum+sandbox.getPersonalTaskSolvedFraction(task),0)),'1','round the aggregate, not each point');
assert.equal(sandbox.formatPersonalSolvedCount((1/3)/83*100),'0,4');
sandbox.personalSolvedMap[partKeys[1]] = {solved:true};
sandbox.personalSolvedMap[partKeys[2]] = {solved:true};
assert.equal(sandbox.isTaskPersonallySolved(partTask),true);
assert.equal(sandbox.getPersonalTaskSolvedFraction(partTask),1);
sandbox.personalSolvedMap[partKeys[1]] = {solved:false};
assert.equal(sandbox.isTaskPersonallySolved(partTask),false);
assert.equal(sandbox.getPersonalTaskSolvedFraction(partTask),2/3);
assert.equal(sandbox.formatSolvedTaskNumberForShare(partTask),'12(a, c)');
sandbox.getTasksForCurrentGrade = () => [partTask];
sandbox.getSelectedMatcenterSeries = () => null;
assert.equal(sandbox.buildSolvedTasksSharePayload().count,2/3);
assert.equal(sandbox.buildSolvedTasksSharePayload().text,'0,67: 12(a, c)');
sandbox.getTasksForCurrentGrade = () => [future, next];
sandbox.getSelectedMatcenterSeries = () => ({ tasks: [future] });
sandbox.personalSolvedMap[keys[0]] = { solved: true };
assert.equal(sandbox.buildSolvedTasksSharePayload().total, 1, 'share respects selected series');
assert.equal(sandbox.buildSolvedTasksSharePayload().count, 1);
assert.equal(sandbox.getPersonalTaskSolvedFraction(future),1);
assert.equal(sandbox.getPersonalTaskSolvedFraction(next),0);
console.log('matcenter workspace: all tests passed');
