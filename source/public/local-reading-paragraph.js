/** Display trusted measurements with safe text nodes; preserve all other wording. */
export function localReadingParagraph(text, className, range) {
    const paragraph = document.createElement('p');
    paragraph.className = className;
    const at = range ? text.indexOf(range.text) : -1;
    if (!range || at < 0) {
        paragraph.textContent = text;
        return paragraph;
    }
    const temperature = (value) => {
        const span = document.createElement('span');
        span.className = 'local-temperature-value';
        span.textContent = value;
        return span;
    };
    paragraph.append(document.createTextNode(text.slice(0, at)), temperature(range.minimum));
    if (range.minimum !== range.maximum)
        paragraph.append(document.createTextNode(' … '), temperature(range.maximum));
    paragraph.append(document.createTextNode(text.slice(at + range.text.length)));
    return paragraph;
}
