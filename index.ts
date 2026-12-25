import { readFile, writeFile } from "fs/promises";

const replaceReadmeContent = async (
  replacements: Array<{ search: RegExp; replaceWith: string }>,
) => {
  let readmeContents = await readFile("README-template.md", "utf-8");

  for (const { search, replaceWith } of replacements) {
    readmeContents = readmeContents.replace(search, replaceWith);
  }

  readmeContents = await updateTeletypeArticleViews(readmeContents);
  await writeFile("README.md", readmeContents);
};

const formatStarsCount = (count: number) => {
  if (count < 1000) {
    return `⭐${count}`;
  }
  return `⭐${(Math.round((count / 1000) * 10) / 10).toFixed(1)}k+️`;
};

const maxRetries = 5;

const fetchJson = async <T>(
  url: string,
  init?: RequestInit,
): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    let error: unknown;

    try {
      const response = await fetch(url, init);
      if (response.ok) {
        return (await response.json()) as T;
      }

      error = new Error(
        `Request to ${url} failed with ${response.status} ${response.statusText}`,
      );
      // GitHub reports rate limits as either 403 or 429
      if (![403, 429].includes(response.status) && response.status < 500) {
        attempt = maxRetries;
      }
    } catch (networkError) {
      error = networkError;
    }

    if (attempt >= maxRetries) {
      throw error;
    }

    const delayMs = 1000 * 2 ** attempt;
    console.warn(`${error}. Retrying in ${delayMs / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
};

const fetchGitHubJson = <T>(path: string): Promise<T> => {
  const token = process.env.GITHUB_TOKEN;
  return fetchJson<T>(`https://api.github.com${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
};

const formatViewsCount = (count: number) => {
  if (count < 1000) {
    return count.toLocaleString("en-US");
  }

  return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K`;
};

const getTeletypeArticleViews = async (articleUrl: string): Promise<number> => {
  const parsedUrl = new URL(articleUrl);
  const articlePath = parsedUrl.pathname.match(/^\/@([^/]+)\/([^/]+)\/?$/);

  if (parsedUrl.hostname !== "teletype.in" || !articlePath) {
    throw new Error(`Unsupported Teletype article URL: ${articleUrl}`);
  }

  const [, blogUri, articleUri] = articlePath;
  const apiUrl =
    `https://teletype.in/api/blogs/uri/${encodeURIComponent(decodeURIComponent(blogUri))}` +
    `/articles/${encodeURIComponent(decodeURIComponent(articleUri))}`;
  const article = await fetchJson<{ views?: unknown }>(apiUrl, {
    headers: {
      Accept: "application/json",
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Referer: articleUrl,
    },
  });

  if (
    typeof article.views !== "number" ||
    !Number.isSafeInteger(article.views) ||
    article.views < 0
  ) {
    throw new Error(
      `Teletype did not return a valid view count for ${articleUrl}`,
    );
  }

  return article.views;
};

const updateTeletypeArticleViews = async (
  readmeContents: string,
): Promise<string> => {
  const blogPostsHeading = "\nBlog posts:\n";
  const headingIndex = readmeContents.indexOf(blogPostsHeading);

  if (headingIndex === -1) {
    throw new Error("README-template.md is missing the Blog posts section");
  }

  const blogPostsStart = headingIndex + blogPostsHeading.length;
  const blogPosts = readmeContents.slice(blogPostsStart);
  const lines = blogPosts.split("\n");
  const updatedLines = await Promise.all(
    lines.map(async (line) => {
      const match = line.match(
        /^(- \[[^\]]+\]\(https:\/\/teletype\.in\/[^)\s]+\))(?: \([^\n)]*views\))?(?: <!-- views -->)?$/i,
      );

      if (!match) {
        return line;
      }

      const articleUrl = match[1].match(/\((https:\/\/[^)]+)\)/)?.[1];
      if (!articleUrl) {
        return line;
      }

      const views = await getTeletypeArticleViews(articleUrl);
      return `${match[1]} (${formatViewsCount(views)} views)`;
    }),
  );

  return `${readmeContents.slice(0, blogPostsStart)}${updatedLines.join("\n")}`;
};

const getMobxPrCount = async (): Promise<number> => {
  const res = await fetchGitHubJson<{ total_count: number }>(
    "/search/issues?q=is:pr+is:closed+author:kubk+repo:mobxjs/mobx",
  );
  return res.total_count;
};

const contributedRepositories = [
  {
    url: "mobxjs/mobx",
    text: ``, // populated dynamically
  },
  {
    url: "phpstan/phpstan",
    text: `[Detect enum duplicated values](https://github.com/phpstan/phpstan-src/pull/2371)`,
  },
  {
    url: "katspaugh/wavesurfer.js",
    text: `[Waveform with rounded bars](https://github.com/katspaugh/wavesurfer.js/pull/1760)`,
  },
  {
    url: "ts-essentials/ts-essentials",
    text: `[Simplify Merge type](https://github.com/ts-essentials/ts-essentials/pull/136)`,
  },
  {
    url: "assistant-ui/assistant-ui",
    text: `[Add support for dynamic headers in EdgeChatAdapter](https://github.com/assistant-ui/assistant-ui/pull/1711)`,
  },
  {
    url: "francisrstokes/construct-js",
    text: `[Use TS assertion signature to avoid type casting](https://github.com/francisrstokes/construct-js/pull/30)`,
  },
  {
    url: "mobxjs/mobx-angular",
    text: `[10 PRs](https://github.com/mobxjs/mobx-angular/pulls?q=is%3Apr+is%3Aclosed+author%3Akubk). Last PR - [Replace Karma with Jest, run tests on CI](https://github.com/mobxjs/mobx-angular/pull/101)`,
  },
];

const getRepositoriesAsString = async () => {
  // Fetch MobX PR count dynamically
  const mobxPrCount = await getMobxPrCount();
  const mobxRepo = contributedRepositories.find((r) => r.url === "mobxjs/mobx")!;
  mobxRepo.text = `[${mobxPrCount} PRs](https://github.com/mobxjs/mobx/pulls?q=is%3Apr+is%3Aclosed+author%3Akubk). Example PR - [Fix type inference of the action callback arguments](https://github.com/mobxjs/mobx/pull/2213)`;

  // Fetch all repository data with star counts first
  const reposWithStars = await Promise.all(
    contributedRepositories.map(async (repo) => {
      console.log("Processing GitHub repo:", repo.url);
      const [, repoName] = repo.url.split("/");
      const result = await fetchGitHubJson<{
        stargazers_count: number;
      }>(`/repos/${repo.url}`);

      return {
        ...repo,
        repoName,
        stars: result.stargazers_count,
        formattedStars: formatStarsCount(result.stargazers_count),
      };
    }),
  );

  // Sort repositories by star count (descending)
  const sortedRepos = reposWithStars.sort((a, b) => b.stars - a.stars);

  // Format the sorted repositories as string
  let newReposContents = "";
  for (const repo of sortedRepos) {
    newReposContents += `- **${repo.repoName}** (${repo.formattedStars}) - ${repo.text} (merged)\n`;
  }

  return newReposContents;
};

(async () => {
  await replaceReadmeContent([
    { search: /\/\/repos/s, replaceWith: await getRepositoriesAsString() },
  ]);
})();
