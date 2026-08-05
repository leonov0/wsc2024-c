import { Injectable } from '@nestjs/common';
import { join } from 'path';
import * as fs from 'fs';

export type ContentFile = {
  frontMatter: FrontMatter;
  html: string;
  date: Date;
};

export type DirectoryItem = {
  type: 'directory' | 'file';
  name: string;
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

@Injectable()
export class AppService {
  private contentPagesPath = join(process.cwd(), 'content-pages');

  public getDirectoryItems(path: string[]) {
    const directoryItems: DirectoryItem[] = [];

    const fullPath = join(this.contentPagesPath, ...path);

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory())
      return directoryItems;

    const items = fs.readdirSync(fullPath, { withFileTypes: true });

    items.forEach((item) => {
      const fullPath = join(item.parentPath, item.name);
      const relativePath = `/${this.getRelativePath(path)}${item.name}`;

      if (
        item.isDirectory() &&
        !(path.length === 0 && item.name === 'images')
      ) {
        directoryItems.push({
          name: item.name,
          type: 'directory',
          fullPath,
          relativePath,
        });
      }

      const date = this.extractDate(item.name);

      if (date === null || date > new Date()) return;

      const parts = fs.readFileSync(fullPath, 'utf-8').split('---\n');

      const filename = item.name.split('.').at(0) || item.name;

      const frontMatter = this.parseFrontMatter(
        filename,
        parts.length > 2 ? parts[1] : undefined,
      );

      if (frontMatter.title.length === 0)
        frontMatter.title = this.extractTitle(filename, parts.pop());

      if (frontMatter.draft) return;

      directoryItems.push({
        name: frontMatter.title,
        type: 'file',
        fullPath,
        relativePath,
        summary: frontMatter.summary,
      });
    });

    return directoryItems.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'file' ? 1 : -1;
      if (a.type === 'file') return b.name.localeCompare(a.name);
      return a.name.localeCompare(b.name);
    });
  }

  public getDirectoryItemsByTag(
    tag: string,
    path: string[] = [],
  ): DirectoryItem[] {
    const fullPath = join(this.contentPagesPath, ...path);

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory())
      throw new Error('Not a directory');

    const items = fs.readdirSync(fullPath, { withFileTypes: true });

    return items
      .flatMap((item) => {
        if (
          item.isDirectory() &&
          !(path.length === 0 && item.name === 'images')
        )
          return this.getDirectoryItemsByTag(tag, [...path, item.name]);

        const fullPath = join(item.parentPath, item.name);
        const date = this.extractDate(item.name);

        if (date === null || date > new Date()) return null;

        const parts = fs.readFileSync(fullPath, 'utf-8').split('---\n');

        if (parts.length < 3) return null;

        const filename = item.name.split('.').at(0)!;

        const frontMatter = this.parseFrontMatter(filename, parts.at(1));

        if (frontMatter.title.length === 0)
          frontMatter.title = this.extractTitle(filename, parts.pop());

        if (frontMatter.draft || !frontMatter.tags.some((t) => tag === t))
          return null;

        return {
          type: 'file',
          name: frontMatter.title,
          fullPath,
          relativePath: `/${this.getRelativePath(path)}${item.name}`,
          summary: frontMatter.summary,
        } as DirectoryItem;
      })
      .filter((item) => item !== null);
  }

  public extractDate(filename: string) {
    if (filename.length < 11) {
      return null;
    }

    const year = Number(filename.slice(0, 4));
    const month = Number(filename.slice(5, 7));
    const day = Number(filename.slice(8, 10));

    if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) {
      return null;
    }

    return new Date(year, month, day);
  }

  public getContentFile(path: string[]) {
    const fullPath = join(this.contentPagesPath, ...path);

    const name = path.pop();

    if (
      !name ||
      !fs.existsSync(fullPath) ||
      fs.statSync(fullPath).isDirectory()
    ) {
      return null;
    }

    const filename = name.split('.').at(0) || name;

    const date = this.extractDate(filename);

    if (date === null) {
      return null;
    }

    const parts = fs.readFileSync(fullPath, 'utf-8').split('---\n');

    const html = this.parseContent(
      parts.length > 2 ? parts[2] : parts[0],
      name.endsWith('.html'),
    );

    const frontMatter = this.parseFrontMatter(
      filename,
      parts.length > 2 ? parts[1] : undefined,
    );

    if (!frontMatter.title) {
      frontMatter.title = this.extractTitle(filename, html);
    }

    return {
      frontMatter,
      html,
      date,
    } satisfies ContentFile;
  }

  public getDirectoryItemsByQuery(
    query: string[],
    path: string[] = [],
  ): DirectoryItem[] {
    const normalizedQuery = query.map((q) => q.trim().toLocaleLowerCase());

    const fullPath = join(this.contentPagesPath, ...path);

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory())
      throw new Error('Not a directory');

    const items = fs.readdirSync(fullPath, { withFileTypes: true });

    return items
      .flatMap((item) => {
        if (
          item.isDirectory() &&
          !(path.length === 0 && item.name === 'images')
        )
          return this.getDirectoryItemsByQuery(query, [...path, item.name]);

        const fullPath = join(item.parentPath, item.name);
        const date = this.extractDate(item.name);

        if (date === null || date > new Date()) return null;

        const parts = fs.readFileSync(fullPath, 'utf-8').split('---\n');

        const filename = item.name.split('.').at(0) || item.name;

        const frontMatter = this.parseFrontMatter(
          filename,
          parts.length > 2 ? parts[1] : undefined,
        );

        if (frontMatter.title.length === 0)
          frontMatter.title = this.extractTitle(filename, parts.pop());

        if (frontMatter.draft) return null;

        const content = parts.length > 2 ? parts.at(2)! : parts.at(0)!;

        const match = normalizedQuery.some(
          (q) =>
            frontMatter.title.toLocaleLowerCase().includes(q) ||
            content.toLocaleLowerCase().includes(q),
        );

        if (!match) return null;

        return {
          type: 'file',
          name: frontMatter.title,
          fullPath,
          relativePath: `/${this.getRelativePath(path)}${item.name}`,
          summary: frontMatter.summary,
        } as DirectoryItem;
      })
      .filter((item) => item !== null);
  }

  private parseFrontMatter(filename: string, frontMatterString?: string) {
    const frontMatter: FrontMatter = {
      title: '',
      tags: [],
      cover: `/images/${filename}.jpg`,
      draft: false,
    };

    frontMatterString?.split('\n').forEach((line) => {
      const [key, ...valueParts] = line.trim().split(': ');

      if (key && valueParts.length > 0) {
        const value = valueParts.join(': ').trim();

        if (key === 'tags') {
          frontMatter.tags = value.split(', ').map((tag) => tag.trim());
        } else if (key === 'draft') {
          frontMatter.draft = value === 'true';
        } else if (key === 'cover') {
          frontMatter.cover = `/images/${value}`;
        } else {
          frontMatter[key] = value;
        }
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

  private getRelativePath(path: string[]) {
    return ['02_module_c', 'heritages', ...path].join('/').concat('/');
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
