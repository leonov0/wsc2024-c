import { Injectable } from '@nestjs/common';
import { basename, join, resolve, sep } from 'path';
import * as fs from 'fs';

export type ContentFile = {
  frontMatter: FrontMatter;
  html: string;
  date: Date;
};

export type DirectoryItem = {
  type: 'directory' | 'file';
  name: string;
  fileName: string;
  fullPath: string;
  relativePath: string;
  summary?: string;
};

export interface FrontMatter {
  title: string;
  tags: string[];
  cover: string;
  summary?: string;
  draft: boolean;
}

type ParsedFile = {
  slug: string;
  date: Date | null;
  frontMatter: FrontMatter;
  content: string;
  isHtml: boolean;
};

const FRONT_MATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n?---\r?\n?([\s\S]*)$/;
const DATE_PREFIX_PATTERN = /^(\d{4})-(\d{2})-(\d{2})-/;
const CONTENT_EXTENSION_PATTERN = /\.(html|txt)$/i;

@Injectable()
export class AppService {
  private contentPagesPath = join(process.cwd(), 'content-pages');

  public getDirectoryItems(path: string[]) {
    const directoryPath = this.resolveDirectory(path);

    if (directoryPath === null) return [];

    const directoryItems: DirectoryItem[] = [];

    for (const entry of fs.readdirSync(directoryPath, {
      withFileTypes: true,
    })) {
      const fullPath = join(directoryPath, entry.name);

      if (entry.isDirectory()) {
        if (path.length === 0 && entry.name === 'images') continue;

        directoryItems.push({
          type: 'directory',
          name: entry.name,
          fileName: entry.name,
          fullPath,
          relativePath: this.getHeritageUrl(path, entry.name),
        });

        continue;
      }

      if (!CONTENT_EXTENSION_PATTERN.test(entry.name)) continue;

      const parsed = this.parseFile(fullPath, entry.name);

      if (!this.isListable(parsed)) continue;

      directoryItems.push(this.toDirectoryItem(parsed, path, entry.name));
    }

    return directoryItems.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      if (a.type === 'directory') return a.fileName.localeCompare(b.fileName);
      return b.fileName.localeCompare(a.fileName);
    });
  }

  public getDirectoryItemsByTag(tag: string): DirectoryItem[] {
    const normalizedTag = tag.trim().toLocaleLowerCase();

    return this.collectPages()
      .filter(({ parsed }) =>
        parsed.frontMatter.tags.some(
          (pageTag) => pageTag.toLocaleLowerCase() === normalizedTag,
        ),
      )
      .map(({ item }) => item);
  }

  public getDirectoryItemsByQuery(query: string[]): DirectoryItem[] {
    const keywords = query
      .map((keyword) => keyword.trim().toLocaleLowerCase())
      .filter((keyword) => keyword.length > 0);

    if (keywords.length === 0) return [];

    return this.collectPages()
      .filter(({ parsed }) =>
        keywords.some(
          (keyword) =>
            parsed.frontMatter.title.toLocaleLowerCase().includes(keyword) ||
            parsed.content.toLocaleLowerCase().includes(keyword),
        ),
      )
      .map(({ item }) => item);
  }

  public getContentFile(path: string[]) {
    const fullPath = this.resolveFile(path);

    if (fullPath === null) return null;

    const parsed = this.parseFile(fullPath, basename(fullPath));

    if (parsed.date === null) return null;

    return {
      frontMatter: parsed.frontMatter,
      html: this.parseContent(parsed.content, parsed.isHtml),
      date: parsed.date,
    } satisfies ContentFile;
  }

  public isDirectory(path: string[]) {
    return this.resolveDirectory(path) !== null;
  }

  public extractDate(filename: string) {
    const match = DATE_PREFIX_PATTERN.exec(filename);

    if (match === null) return null;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }

    return date;
  }

  private collectPages(
    path: string[] = [],
  ): { item: DirectoryItem; parsed: ParsedFile }[] {
    const directoryPath = this.resolveDirectory(path);

    if (directoryPath === null) return [];

    const pages = fs
      .readdirSync(directoryPath, { withFileTypes: true })
      .flatMap((entry) => {
        const fullPath = join(directoryPath, entry.name);

        if (entry.isDirectory()) {
          if (path.length === 0 && entry.name === 'images') return [];
          return this.collectPages([...path, entry.name]);
        }

        if (!CONTENT_EXTENSION_PATTERN.test(entry.name)) return [];

        const parsed = this.parseFile(fullPath, entry.name);

        if (!this.isListable(parsed)) return [];

        return [
          { item: this.toDirectoryItem(parsed, path, entry.name), parsed },
        ];
      });

    return pages.sort((a, b) => b.item.fileName.localeCompare(a.item.fileName));
  }

  private isListable(parsed: ParsedFile) {
    return (
      parsed.date !== null &&
      parsed.date <= new Date() &&
      !parsed.frontMatter.draft
    );
  }

  private toDirectoryItem(
    parsed: ParsedFile,
    path: string[],
    fileName: string,
  ): DirectoryItem {
    return {
      type: 'file',
      name: parsed.frontMatter.title,
      fileName,
      fullPath: join(this.contentPagesPath, ...path, fileName),
      relativePath: this.getHeritageUrl(path, parsed.slug),
      summary: parsed.frontMatter.summary,
    };
  }

  private parseFile(fullPath: string, fileName: string): ParsedFile {
    const slug = fileName.replace(CONTENT_EXTENSION_PATTERN, '');
    const text = fs.readFileSync(fullPath, 'utf-8');

    const match = FRONT_MATTER_PATTERN.exec(text);
    const content = match ? match[2] : text;

    const frontMatter = this.parseFrontMatter(slug, match?.[1]);

    if (frontMatter.title.length === 0) {
      frontMatter.title = this.extractTitle(slug, content);
    }

    return {
      slug,
      date: this.extractDate(fileName),
      frontMatter,
      content,
      isHtml: /\.html$/i.test(fileName),
    };
  }

  private parseFrontMatter(filename: string, frontMatterString?: string) {
    const frontMatter: FrontMatter = {
      title: '',
      tags: [],
      cover: `/images/${filename}.jpg`,
      draft: false,
    };

    frontMatterString?.split('\n').forEach((line) => {
      const separatorIndex = line.indexOf(':');

      if (separatorIndex === -1) return;

      const key = line.slice(0, separatorIndex).trim();
      const value = line.slice(separatorIndex + 1).trim();

      if (key.length === 0 || value.length === 0) return;

      if (key === 'tags') {
        frontMatter.tags = value
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0);
      } else if (key === 'draft') {
        frontMatter.draft = value === 'true';
      } else if (key === 'cover') {
        frontMatter.cover = `/images/${value}`;
      } else if (key === 'title') {
        frontMatter.title = value;
      } else if (key === 'summary') {
        frontMatter.summary = value;
      }
    });

    return frontMatter;
  }

  private extractTitle(filename: string, content?: string) {
    const heading = content ? this.extractH1Text(content) : null;

    if (heading !== null) return heading;

    const title = filename.slice(11).split('-').join(' ');
    return title.at(0)?.toLocaleUpperCase().concat(title.substring(1)) || '';
  }

  private extractH1Text(content: string): string | null {
    const h1Start = content.indexOf('<h1');
    if (h1Start === -1) return null;

    const h1TagEnd = content.indexOf('>', h1Start);
    if (h1TagEnd === -1) return null;

    const h1Close = content.indexOf('</h1>', h1TagEnd);
    if (h1Close === -1) return null;

    return content.slice(h1TagEnd + 1, h1Close);
  }

  private getHeritageUrl(path: string[], slug: string) {
    return `/${['02_module_c', 'heritages', ...path, slug]
      .map((segment) => encodeURIComponent(segment))
      .join('/')}`;
  }

  private resolveWithinContentPages(path: string[]) {
    const root = resolve(this.contentPagesPath);
    const target = resolve(root, ...path);

    if (target !== root && !target.startsWith(root + sep)) return null;

    return target;
  }

  private resolveDirectory(path: string[]) {
    const target = this.resolveWithinContentPages(path);

    if (
      target === null ||
      !fs.existsSync(target) ||
      !fs.statSync(target).isDirectory()
    ) {
      return null;
    }

    return target;
  }

  private resolveFile(path: string[]) {
    const target = this.resolveWithinContentPages(path);

    if (target === null) return null;

    for (const candidate of [`${target}.html`, `${target}.txt`, target]) {
      if (
        CONTENT_EXTENSION_PATTERN.test(candidate) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return candidate;
      }
    }

    return null;
  }

  private parseContent(content: string, isHtml: boolean) {
    if (isHtml) {
      return content.replaceAll('src="', ' src="/images/');
    }

    const imageExtensions = ['png', 'jpeg', 'jpg'];

    return content.split('\n').reduce((acc, line) => {
      const extension = line.split('.').pop();

      return line.trim() && extension && imageExtensions.includes(extension)
        ? acc.concat(
            `<img src="/images/${line}" alt="${line.split('.').at(0)}">`,
          )
        : acc.concat(`<p>${line}</p>`);
    }, '');
  }
}
