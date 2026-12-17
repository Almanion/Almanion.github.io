/* Print page zero is the contents; all later pages have a single serial number.
 * Heading IDs let the contents use actual PDF layout, not estimated heights. */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.AlmanionPdfPagination = api;
})(typeof window !== 'undefined' ? window : null, function () {
    'use strict';
    function heading(text, level, entries, options = {}) {
        text = String(text || '').replace(/\s+/g, ' ').trim();
        const id = 'pdf-heading-' + entries.length;
        const node = { text, id, fontSize: level < 2 ? 12 : 11.5, bold: true, margin: [0, 4, 0, 8], headlineLevel: 1, newSection: true, ...options };
        entries.push({ id, text, level, getPage: () => node.positions?.[0]?.pageNumber - 1 });
        return node;
    }
    // pdfmake 0.2.20 resolves its TOC references after layout, just before drawing
    // the numbers. Reserve five digits like its built-in TOC, but count from zero.
    // The link still points to the original heading, including after a page break.
    function numberCell(entry) {
        // Keep the live reference out of JSON snapshots taken before layout.
        const reference = Object.defineProperty({}, 'positions', {
            get() {
                const pageNumber = entry.getPage();
                if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error('Не удалось определить страницы содержания.');
                return [{ pageNumber }];
            }
        });
        return {
            text: '00000', linkToDestination: entry.id, alignment: 'right',
            margin: [0, entry.level === 0 ? 4 : 0, 0, 0],
            _tocItemRef: reference
        };
    }
    function contents(entries, english) {
        return {
            stack: [
                { text: english ? 'Contents' : 'Содержание', fontSize: 12, bold: true, margin: [0, 0, 0, 12] },
                { table: { widths: ['*', 36], dontBreakRows: true, body: entries.map(entry => [
                    { text: entry.text, linkToDestination: entry.id, bold: entry.level === 0, margin: [entry.level * 12, entry.level === 0 ? 4 : 0, 6, 0] },
                    numberCell(entry)
                ]) }, layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 2, paddingBottom: () => 2 }, fontSize: 9.5, lineHeight: 1.15 }
            ],
            pageBreak: 'after'
        };
    }
    function locate(pages, entries) {
        const wanted = new Set(entries.map(entry => entry.id));
        const result = {};
        pages.forEach((page, index) => {
            for (const { type, item } of page.items) {
                const id = item._node?.id;
                if (type === 'line' && wanted.has(id) && result[id] === undefined) result[id] = index;
            }
        });
        if (entries.some(entry => result[entry.id] === undefined)) throw new Error('Не удалось определить страницы содержания.');
        return result;
    }
    // Check the actual rendered digits independently of the position callback.
    // A changed pdfmake API must never leave placeholders in a downloaded file.
    function verify(pages, locations) {
        const missing = new Set(Object.keys(locations));
        for (const page of pages) {
            for (const { type, item } of page.items) {
                if (type !== 'line' || !item._pageNodeRef) continue;
                const id = item.inlines[0]?.linkToDestination;
                if (!missing.delete(id) || item.inlines.map(part => part.text).join('') !== String(locations[id])) {
                    throw new Error('Неверные номера страниц в содержании PDF.');
                }
            }
        }
        if (missing.size) throw new Error('Не все страницы указаны в содержании PDF.');
    }
    function footer(page) {
        return { columns: [{ text: '@Almanion239' }, { text: String(page - 1), alignment: 'right' }], margin: [39.69, 16, 39.69, 0], fontSize: 9, color: '#535963' };
    }
    return Object.freeze({ heading, contents, locate, verify, footer });
});
