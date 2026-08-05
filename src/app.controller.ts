import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
} from '@nestjs/common';
import { AppService, type DirectoryItem } from './app.service';
import type { Response } from 'express';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  public getIndex(@Res() response: Response) {
    const directoryItems = this.appService.getDirectoryItems([]);
    const html = this.renderDirectory(directoryItems);
    return response.send(this.addHtmlTemplate(html));
  }

  @Get('heritages/*path')
  public getHeritagePath(
    @Param('path') path: string[],
    @Res() response: Response,
  ) {
    const contentFile = this.appService.getContentFile(path);

    if (contentFile !== null) {
      return response.send(
        this.addHtmlTemplate(`<div class="article-header">
                                <img src="${contentFile.frontMatter.cover}" alt="${contentFile.frontMatter.title}" class="article-header__image">
                                <h1 class="article-header__title">${contentFile.frontMatter.title}</h1>
                              </div>
                              <div class="article-layout">
                                <main class="article">
                                  ${contentFile.html}
                                </main>
                                <aside class="aside">
                                  <div>
                                    <span>Date: </span>
                                    <time datetime="${this.formatDate(contentFile.date)}">${this.formatDate(contentFile.date)}</time>
                                  </div>
                                  <div>
                                    <span>Tags: </span>
                                    <ul class="aside__tag-list">
                                      ${contentFile.frontMatter.tags.map((tag) => `<a href="/02_module_c/tags/${encodeURIComponent(tag)}">${tag}</a>`).join(' ')}
                                    </ul>
                                  </div>
                                  ${
                                    contentFile.frontMatter.draft
                                      ? `<div>
                                          <span>Draft: </span>
                                          <span>true</span>
                                        </div>
                                        `
                                      : ''
                                  }
                                </aside>
                              </div>
        `),
      );
    }

    if (!this.appService.isDirectory(path)) {
      throw new NotFoundException();
    }

    const directoryItems = this.appService.getDirectoryItems(path);
    const html = this.renderDirectory(directoryItems);
    return response.send(this.addHtmlTemplate(html));
  }

  @Get('tags/:tag')
  public getTag(@Param('tag') tag: string, @Res() response: Response) {
    const directoryItems = this.appService.getDirectoryItemsByTag(tag);
    const html = this.renderDirectory(directoryItems);
    return response.send(this.addHtmlTemplate(html));
  }

  private formatDate(date: Date) {
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  @Get('search')
  public search(@Query('q') query: string, @Res() response: Response) {
    if (!query) {
      return response.redirect('/02_module_c');
    }
    const contentItems = this.appService.getDirectoryItemsByQuery(
      query.split('/'),
    );
    const html = this.addHtmlTemplate(
      this.renderDirectory(contentItems, query),
    );
    response.send(html);
  }

  private renderDirectory(directoryItems: DirectoryItem[], query?: string) {
    return `<form action="/02_module_c/search" method="get">
              <input type="search" name="q" placeholder="Search..." value="${query || ''}">
              <button type="submit">Search</button>
            </form>
            <ul>${directoryItems
              .map((item) => {
                return `
                  <li>
                    <a href="${item.relativePath}">
                      ${
                        item.type === 'directory'
                          ? `./${item.name}`
                          : `<article>
                              <h2>${item.name}</h2>
                              ${item.summary ? `<p>${item.summary}</p>` : ''}
                            </article>`
                      }</a>
                  </li>
                `;
              })
              .join('')}</ul>`;
  }

  private addHtmlTemplate(body: string) {
    return `<!DOCTYPE html>
            <html lang="en">
            <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <title>Document</title>
              <style>
                * {
                  margin: 0;
                  padding: 0;
                }

                body {
                  min-height: 100dvh;
                  background-color: lightgrey;
                }

                img {
                  width: 100%
                }

                .article-header {
                  position: relative;
                  margin-bottom: 4rem;
                }

                .article-header__title {
                  position: absolute;
                  bottom: -2rem;
                  background-color: black;
                  color: white;
                  padding: 1rem;
                  left: 25%;
                  right: 25%;
                  font-variant-ligatures: common-ligatures;
                }

                .aside {
                  height: fit-content;
                  padding: 1rem;
                  background-color: white;
                  position: sticky;
                  top: 4rem;
                }

                .aside__tag-list {
                  display: inline;
                }

                .article-layout {
                  position: relative;
                  max-width: 80%;
                  margin-inline: auto;
                  display: grid;
                  grid-template-columns: 1fr 200px;
                }

                .article {
                  padding: 1rem;
                  background-color: white;
                }

                .article p:first-of-type::first-letter {
                  float: left;
                  font-size: 3rem;
                  line-height: 1;
                  padding: 0.05em 0.12em 0 0;
                }

                .lightbox {
                  position: fixed;
                  top: 0;
                  left: 0;
                  width: 100%;
                  height: 100%;
                  background: rgba(0, 0, 0, 0.8);
                  display: none;
                  justify-content: center;
                  align-items: center;
                  z-index: 1000;
                }

                .lightbox img {
                  max-width: 90%;
                  max-height: 90%;
                  object-fit: contain;
                }
              </style>
            </head>
            <body>
              ${body}
              <script>
                document.addEventListener('DOMContentLoaded', () => {
                  const coverImg = document.querySelector('.article-header__image');
                  if (coverImg) {
                    document.addEventListener('mousemove', (e) => {
                      const rect = coverImg.getBoundingClientRect();
                      const x = e.clientX - rect.left;
                      const y = e.clientY - rect.top;
                      const gradient = \`radial-gradient(circle at \${x}px \${y}px, black, rgba(255,255,255,0) 300px)\`;
                      coverImg.style.webkitMaskImage = gradient;
                      coverImg.style.maskImage = gradient;
                    });
                  }

                  const lightbox = document.createElement('div');
                  lightbox.className = 'lightbox';
                  document.body.appendChild(lightbox);
                  
                  const closeLightbox = () => {
                    lightbox.style.display = 'none';
                    window.removeEventListener('scroll', closeLightbox);
                  };
                  
                  lightbox.addEventListener('click', closeLightbox);

                  const articleImages = document.querySelectorAll('.article img');
                  articleImages.forEach(img => {
                    img.addEventListener('click', (e) => {
                      e.stopPropagation();
                      const clone = document.createElement('img');
                      clone.src = img.src;
                      clone.alt = img.alt;
                      lightbox.appendChild(clone);
                      lightbox.style.display = 'flex';
                      
                      window.addEventListener('scroll', closeLightbox);
                    });
                  });
                });
              </script>
            </body>
            </html>
    `;
  }
}
