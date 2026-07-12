import htmlPdf from 'html-pdf-node';

export const exportWorkToPdf = async (title: string, content: string): Promise<Buffer> => {
  const html = `
    <!DOCTYPE html><html><head>
    <style>
      body { font-family: Georgia, serif; padding: 60px; max-width: 700px; margin: auto; }
      h1   { font-size: 2rem; margin-bottom: 1rem; }
      p    { line-height: 1.8; font-size: 1rem; }
      .wilde-brand { font-size: 0.75rem; color: #999; text-align: center; margin-top: 60px; }
    </style></head><body>
    <h1>${title}</h1>
    <div>${content}</div>
    <p class="wilde-brand">Created with WILDE · Where Creatives find their voice.</p>
    </body></html>`;

  const buffer = await htmlPdf.generatePdf({ content: html }, { format: 'A4' });
  return buffer;
};
