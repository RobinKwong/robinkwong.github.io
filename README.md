# robinkwong.com

The website of Robin Kwong, an independent consultant: https://robinkwong.com

A Jekyll site, published by GitHub Pages from the `master` branch.

## What's where

- `index.html`, `_pages/about.html`, `_pages/writing.html`: the home, About and Writing pages, on the `site` layout (`_layouts/site.html`).
- `_posts/`: the blog. Each post's `kind` and `group` front matter place it on the Writing page.
- `assets/`: the site's stylesheets, fonts and images.
- Older pages (canon, recommendations, press, the moving sale) keep the earlier layout (`_layouts/default.html`, `css/main.scss`) at their original addresses.

## Building locally

github-pages 232 does not install on Ruby 4, so the site builds on Homebrew's `ruby@3.3` (pinned in `.ruby-version`). It is keg-only, so put it first on the PATH:

    export PATH=/opt/homebrew/opt/ruby@3.3/bin:$PATH
    bundle install
    bundle exec jekyll serve
