const fs = require('node:fs');
const path = require('node:path');
const { ROOT, ORIGIN, read, write, insert, escape, json, snippet, breadcrumbs } = require('./site');
const { brandedTitle, cover, metadata, publisher } = require('./metadata');
const { staticSitemap } = require('./generate_sitemap');
const { sharePath } = require('../ai-games/share-link.mjs');

function parseFrontmatter(text) {
    const match = text.match(/^---\n([^]*?)\n---\n/);
    if (!match) throw new Error('Missing post metadata');
    const data = {};
    for (const line of match[1].split('\n')) {
        const [key, ...rest] = line.split(':');
        data[key.trim()] = rest.join(':').trim().replace(/^["']|["']$/g, '').replaceAll('\\"','"');
    }
    return { data, content:text.slice(match[0].length).trim() };
}

// The posts use headings, short paragraphs, lists, internal links and one store CTA.
function markdown(text) {
    const inline = line => escape(line)
        .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>')
        .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g,'<img loading="lazy" alt="$1" src="$2">')
        .replace(/\[([^\]]+)\]\((\/[\w./-]*)\)/g,'<a href="$2">$1</a>');
    const output = [];
    let list = false;
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (list && !line.startsWith('* ')) { output.push('</ul>'); list = false; }
        if (!line || line === '<br>') continue;
        if (line.startsWith('* ')) {
            if (!list) output.push('<ul>');
            list = true;
            output.push('<li>' + inline(line.slice(2)) + '</li>');
        } else if (line.startsWith('### ')) output.push('<h3>' + inline(line.slice(4)) + '</h3>');
        else if (/^#{1,2} /.test(line)) output.push('<h2>' + inline(line.replace(/^#+ /,'')) + '</h2>');
        else if (line.startsWith('<a href="https://play.google.com/store/apps/details?id=dif.instantgames"')) {
            output.push('<a class="pill primary" href="https://play.google.com/store/apps/details?id=dif.instantgames">Create a game on Android</a>');
        } else output.push('<p>' + inline(line) + '</p>');
    }
    if (list) output.push('</ul>');
    return output.join('\n');
}

function build() {
    const template = read('blog/template.html');
    const posts = [];
    for (const file of fs.readdirSync(path.join(ROOT, 'blog/posts')).filter(file => file.endsWith('.md')).sort()) {
        const {data, content} = parseFrontmatter(read('blog/posts/' + file));
        const id = file.slice(0,-3);
        const url = '/blog/' + id + '.html';
        const title = data.title;
        if (!title || !/^[a-z0-9-]+$/.test(id) || (data.featuredGameId && !/^[\w-]+$/.test(data.featuredGameId))) {
            throw new Error('Invalid blog metadata for ' + file);
        }
        const description = snippet(data.review || title);
        const imageUrl = new URL(data.imageUrl || cover, ORIGIN).href;
        const post = {id, ...data, url, imageUrl, description, snippet:description};
        const schema = {
            '@context':'https://schema.org', '@graph':[
                {'@type':'BlogPosting', headline:title, description, image:imageUrl,
                    datePublished:data.date, author:{'@id':publisher['@id']}, publisher, mainEntityOfPage:ORIGIN + url,
                    isPartOf:{'@type':'Blog', url:ORIGIN + '/blog/'}},
                breadcrumbs([['Home','/'],['Blog','/blog/'],[title,url]]).schema
            ]
        };
        const fields = {...Object.fromEntries(Object.entries(post).map(([key,value]) => [key,escape(value)])),
            playPath:post.featuredGameId ? sharePath(post.featuredGameId) : '',
            metadata:metadata({title:brandedTitle(data.featuredGameId ? title + ' – Review' : title),
                description, url:ORIGIN + url, published:data.date,
                image:imageUrl, imageAlt:data.imageAlt || (data.featuredGameId ? 'Game preview for ' + title : title)}),
            schema:json(schema), content:markdown(content)};
        const html = template.replace(/{{#if (\w+)}}([^]*?){{\/if}}/g, (_, key, block) => post[key] ? block : '')
            .replace(/{{(\w+)}}/g, (_, key) => fields[key] ?? '');
        write(url.slice(1), html);
        posts.push(post);
    }
    posts.sort((a,b) => b.date.localeCompare(a.date));
    write('blog/list.json', JSON.stringify(posts, null, 2));
    const cards = posts.map((post,i) => `<div class="col-md-6 col-lg-4 mb-4">
              <a class="blog-card" href="${post.url}">
                <img src="${escape(post.imageUrl)}" width="640" height="360" alt=""${i>=3 ? ' loading="lazy"' : ''}>
                <div class="blog-card-content">
                  <span class="blog-meta">${escape(post.category)} · <time>${escape(post.date)}</time></span>
                  <h2 class="blog-card-title">${escape(post.title)}</h2>
                  <p class="blog-card-snippet">${escape(snippet(post.description,105))}</p>
                  <span>Read article →</span>
                </div>
              </a>
            </div>`).join('\n');
    write('blog/index.html', insert(read('blog/index.html'), 'articles', cards));
    const reviews = posts.filter(post => post.featuredGameId).slice(0, 4);
    const stories = `<section class="shelf"><div class="bar"><h2>Game reviews</h2><a class="text-link" href="/blog/">All stories</a></div>
    <ul>${reviews.map(post => `<li><a class="text-link" href="${post.url}">${escape(post.title)}</a></li>`).join('\n')}</ul></section>`;
    write('ai-games/library/index.html', insert(read('ai-games/library/index.html'), 'game-stories', stories));
    staticSitemap();
}

build();
