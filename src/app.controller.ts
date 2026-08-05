import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { AppService, type DirectoryItem } from './app.service';
import type { Response } from 'express';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  public getIndex(@Res() response: Response) {
    const directoryItems = this.appService.getDirectoryItems([]);
    const html = this.renderDirectory(directoryItems);
    return response.send(html);
  }

  @Get('heritages/*path')
  public getHeritagePath(
    @Param('path') path: string[],
    @Res() response: Response,
  ) {
    const lastSegment = path.at(-1);

    if (lastSegment && this.appService.extractDate(lastSegment)) {
      const contentFile = this.appService.getContentFile(path);

      if (contentFile === null) {
        throw new NotFoundException();
      }

      return response.send(contentFile.html);
    }

    const directoryItems = this.appService.getDirectoryItems(path);
    const html = this.renderDirectory(directoryItems);
    return response.send(html);
  }

  private renderDirectory(directoryItems: DirectoryItem[]) {
    return `<ul>${directoryItems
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
}
