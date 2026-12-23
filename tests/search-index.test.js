const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseEntries, build, cleanText } = require('../performance/build-search-index');

const {
    plainText, formulaKey, formulaRows, writtenFormulas, formulaQuery, formulaScore,
    wordQuery, matchedWords, bestBlock
} = require('../search-text');

for (const [formula, expected] of [
    ['', ''],
    ['  Объём   сосуда  ', 'Объём сосуда'],
    ['$\\frac{240}{12}$, \\sqrt{121}', '240/12, √(121)'],
    ['\\begin{aligned}\\left(\\mathrm{Fe}_2\\right)^3\\end{aligned}', '(Fe₂)³'],
    ['\\alpha + \\Gamma = \\operatorname{const}', 'α + Γ = const'],
    ['Давление \\(p_0\\), температура \\[T_{12}\\]', 'Давление p₀, температура T₁₂']
]) {
    assert.equal(plainText(formula), expected);
    assert.equal(cleanText(formula), expected);
}
assert.equal(cleanText('x&nbsp;&lt;&nbsp;\\sqrt{121}'), 'x < √(121)');

for (const [source, typed] of [
    ['\\boxed{pV=\\nu RT}.', 'pV = νRT'],
    ['G\\frac{m_1 m_2}{r^2}', 'G*m1*m2/r²'],
    ['\\frac{a+b}{c+d}', '(a+b)/(c+d)'],
    ['\\sqrt{a^2+b^2}', 'sqrt(a² + b²)'],
    ['\\sqrt{2}', '√2'],
    ['\\cos\\varphi', 'cos(phi)'],
    ['\\tan\\alpha', 'tg(alpha)'],
    ['10^{-3}', '10^-3'],
    ['10^{-12}', '10^(-12)'],
    ['\\rho=\\frac{m}{V}', 'rho=m/V'],
    ['\\mathrm{H}_2\\mathrm{SO}_4', 'H₂SO₄'],
    ['SO_4^{2-}', 'SO₄²⁻'],
    ['H_2 + Cl_2 \\to 2HCl', 'H2 + Cl2 -> 2HCl']
]) assert.equal(formulaKey(source), formulaKey(typed), typed);
for (const [equation, other] of [
    ['Co', 'CO'], ['x²', 'x2'], ['v=s/t', 'v=s*t'], ['\\frac{a}{b+c}', 'a/b+c'], ['2*3', '23']
]) assert.notEqual(formulaKey(equation), formulaKey(other));
assert.ok(formulaScore('pV=νRT', formulaQuery('PV = nRT')));
assert.ok(formulaScore('pV=νRT', formulaQuery('nuRT=pV')));
assert.ok(formulaScore('pV=nRT', formulaQuery('pV=νRT')));
assert.ok(formulaScore('ρ', formulaQuery('rho')));
assert.ok(formulaScore('sinx', formulaQuery('sin x')));
assert.ok(formulaScore('x^20+x^2', formulaQuery('x²')));
assert.equal(formulaScore('x^20', formulaQuery('x²')), 0);
assert.equal(formulaScore('p=νkT', formulaQuery('p=nkT')), 0);
assert.ok(formulaScore('H2SO4', formulaQuery('h2so4')));
assert.equal(formulaScore('CO', formulaQuery('Co')), 0);
assert.deepEqual(writtenFormulas('Газ: pV=νRT. Реакция: H₂ + Cl₂ → 2HCl.').map(m => m[0]), ['pV=νRT', 'H₂ + Cl₂ → 2HCl']);
assert.equal(formulaKey('{'.repeat(200) + 'x'), '');
assert.equal(formulaQuery('газовые законы'), null);
assert.equal(formulaQuery('молекулярно-кинетическая теория'), null);
assert.deepEqual(formulaRows('\\begin{aligned}a&=b\\\\[4pt] c&=d.\\end{aligned}'), ['a=b', 'c=d.']);

const root = path.join(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'search.js'), 'utf8');
assert.match(client, /loadBuiltIndex\(\)/, 'the browser must prefer the generated index');
assert.match(client, /Promise\.allSettled\(PAGES\.map\(loadPage\)\)/, 'legacy pages must remain a safe fallback');
const parsed = parseEntries(`
    <article class="topic" id="law">
        <h2 class="topic-title">Закон Ньютона</h2>
        <div class="definition-box"><strong>Сила</strong> — мера взаимодействия.</div>
        <button class="bookmark-btn">Не индексировать</button>
        <span class="katex-html">duplicate formula</span>
    </article>`, { path: 'physics.html', label: 'Физика' });

const [entityExample] = parseEntries('<article class="topic" id="entity">&amp;lt; и &lt;</article>', { path: 'math.html', label: 'Алгебра' });
assert.equal(entityExample.text, '&lt; и <');

assert.strictEqual(parsed.length, 1);
assert.strictEqual(parsed[0].id, 'law');
assert.strictEqual(parsed[0].title, 'Закон Ньютона');
assert.match(parsed[0].text, /мера взаимодействия/);
assert.doesNotMatch(parsed[0].text, /Не индексировать|duplicate formula/);

// Block offsets refer to decoded source, not HTML bytes or flattened TeX.
const [topic] = parseEntries(
    '<article class="topic" id="gas"><h3>Газ &amp; температура</h3>' +
    '<div class="theorem-box">Закон <div class="proof-box">Внутри \\(T_0\\).</div> Верно.</div>' +
    '<button><div class="formula-box">Не включать</div></button><div class="remark-box"></div>' +
    '<div class="definition-box">Диффузия&nbsp;—<br> перенос частиц.</div></article>',
    { path: 'physics.html', label: 'Физика' }
);
const parts = topic.blocks.map(([start, end, kind]) => [kind, topic.text.slice(start, end)]);
assert.deepStrictEqual(parts, [
    ['proof', 'Внутри \\(T_0\\).'],
    ['statement', 'Закон Внутри \\(T_0\\). Верно.'],
    ['definition', 'Диффузия — перенос частиц.']
]);

const request = wordQuery(['определение', 'диффузии']);
assert.deepStrictEqual(matchedWords('диффузия — явление', request), ['диффузия']);
assert.strictEqual(matchedWords('электромагнитные линзы и ломаные', wordQuery(['ома'])), null);
assert.deepStrictEqual(matchedWords('закон ома', wordQuery(['формула', 'закона', 'ома'])), ['закон', 'ома']);
assert.deepStrictEqual(matchedWords('закон дальтона', wordQuery(['дальтон'])), ['дальтона']);
assert.strictEqual(matchedWords('тепловая машина', wordQuery(['формула'])), null);
assert.strictEqual(matchedWords('газа', wordQuery(['газ', 'масса'])), null);
assert.strictEqual(bestBlock([
    { kind: 'remark', normalizedText: 'пример диффузии' },
    { kind: 'definition', normalizedText: 'диффузия - перенос частиц' }
], request).block.kind, 'definition');
assert.strictEqual(bestBlock([
    { kind: 'formula', normalizedText: 'формула тонкой линзы' },
    { kind: 'derivation', normalizedText: 'вывод формулы кпд двигателя η = a/q' }
], wordQuery(['формула', 'кпд'])).block.kind, 'derivation');

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'almanion-search-'));
try {
    const result = build({ root, site: root, output: path.join(temporary, 'search-index.json') });
    const document = JSON.parse(fs.readFileSync(result.output, 'utf8'));
    assert.strictEqual(document.schemaVersion, 1);
    assert.match(document.version, /^[a-f0-9]{16}$/);
    assert.ok(document.entries.length > 50, 'production notes must produce a useful index');
    assert.ok(document.entries.every(entry => entry.page && entry.subject && entry.id && entry.title && entry.text));
    assert.ok(document.entries.some(entry => entry.page === 'physics-10.html' && /Термодинамический/.test(entry.title)));
    assert.ok(document.entries.every(entry => entry.page !== 'english.html'), 'private vocabulary must never be indexed');
} finally {
    fs.rmSync(temporary, { recursive: true, force: true });
}

console.log('build-time search index: all tests passed');
