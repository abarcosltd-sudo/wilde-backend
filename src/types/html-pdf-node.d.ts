declare module 'html-pdf-node' {
  interface Options {
    format?: string;
    path?: string;
    [key: string]: any;
  }

  interface File {
    content?: string;
    url?: string;
  }

  export function generatePdf(file: File, options?: Options): Promise<Buffer>;
}
