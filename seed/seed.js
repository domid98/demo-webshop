// Creates dummy test data in this repository: labels, milestones, issues
// with comments, pull requests (one merged, one open) and a release with
// an attached file. Items that already exist are skipped, so the workflow
// can be run again safely.

const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAUSE = 1200; // GitHub limits how fast new content can be created

module.exports = async ({ github, context, core }) => {
  const { owner, repo } = context.repo;
  const actor = context.actor;
  const root = process.env.GITHUB_WORKSPACE;
  const data = JSON.parse(fs.readFileSync(path.join(root, 'seed', 'seed-data.json'), 'utf8'));
  const summary = { labels: 0, milestones: 0, issues: 0, comments: 0, pulls: 0, releases: 0 };

  const { data: repoInfo } = await github.rest.repos.get({ owner, repo });
  const base = repoInfo.default_branch;

  // Labels
  for (const label of data.labels || []) {
    try {
      await github.rest.issues.createLabel({ owner, repo, ...label });
      summary.labels++;
    } catch (e) {
      if (e.status !== 422) throw e; // 422 = already exists
    }
  }

  // Milestones
  const existingMilestones = await github.paginate(github.rest.issues.listMilestones, { owner, repo, state: 'all', per_page: 100 });
  const milestoneNumbers = Object.fromEntries(existingMilestones.map((m) => [m.title, m.number]));
  for (const m of data.milestones || []) {
    if (milestoneNumbers[m.title]) continue;
    const { data: created } = await github.rest.issues.createMilestone({
      owner, repo, title: m.title, description: m.description, due_on: m.due_on,
    });
    milestoneNumbers[m.title] = created.number;
    if (m.closed) {
      await github.rest.issues.updateMilestone({ owner, repo, milestone_number: created.number, state: 'closed' });
    }
    summary.milestones++;
  }

  // Issues
  const existingIssues = await github.paginate(github.rest.issues.listForRepo, { owner, repo, state: 'all', per_page: 100 });
  const issueNumbers = Object.fromEntries(existingIssues.filter((i) => !i.pull_request).map((i) => [i.title, i.number]));
  for (const issue of data.issues || []) {
    if (issueNumbers[issue.title]) continue;
    const { data: created } = await github.rest.issues.create({
      owner, repo,
      title: issue.title,
      body: issue.body,
      labels: issue.labels || [],
      milestone: issue.milestone ? milestoneNumbers[issue.milestone] : undefined,
      assignees: issue.assign_to_me ? [actor] : [],
    });
    issueNumbers[issue.title] = created.number;
    summary.issues++;
    await sleep(PAUSE);
    for (const body of issue.comments || []) {
      await github.rest.issues.createComment({ owner, repo, issue_number: created.number, body });
      summary.comments++;
      await sleep(PAUSE);
    }
    if (issue.closed) {
      await github.rest.issues.update({
        owner, repo, issue_number: created.number, state: 'closed',
        state_reason: issue.closed === 'not_planned' ? 'not_planned' : 'completed',
      });
    }
  }

  // Pull requests
  for (const pr of data.pull_requests || []) {
    const { data: existing } = await github.rest.pulls.list({ owner, repo, state: 'all', head: `${owner}:${pr.branch}` });
    if (existing.length) continue;

    const { data: baseRef } = await github.rest.git.getRef({ owner, repo, ref: `heads/${base}` });
    try {
      await github.rest.git.createRef({ owner, repo, ref: `refs/heads/${pr.branch}`, sha: baseRef.object.sha });
    } catch (e) {
      if (e.status !== 422) throw e;
    }

    for (const file of pr.files) {
      let sha;
      try {
        const { data: current } = await github.rest.repos.getContent({ owner, repo, path: file.path, ref: pr.branch });
        sha = current.sha;
      } catch (e) {
        if (e.status !== 404) throw e;
      }
      await github.rest.repos.createOrUpdateFileContents({
        owner, repo, path: file.path, branch: pr.branch, sha,
        message: file.commit_message,
        content: Buffer.from(file.content, 'utf8').toString('base64'),
      });
      await sleep(PAUSE);
    }

    let body = pr.body;
    if (pr.closes_issue && issueNumbers[pr.closes_issue]) {
      body += `\n\nCloses #${issueNumbers[pr.closes_issue]}`;
    }

    let created;
    try {
      ({ data: created } = await github.rest.pulls.create({ owner, repo, title: pr.title, head: pr.branch, base, body }));
    } catch (e) {
      core.warning(
        `Could not create pull request "${pr.title}" (${e.message}). ` +
        'Check Settings > Actions > General > "Allow GitHub Actions to create and approve pull requests", then run the workflow again.'
      );
      continue;
    }
    summary.pulls++;
    await sleep(PAUSE);

    for (const c of pr.comments || []) {
      await github.rest.issues.createComment({ owner, repo, issue_number: created.number, body: c });
      summary.comments++;
      await sleep(PAUSE);
    }
    if (pr.review_comment) {
      try {
        await github.rest.pulls.createReview({ owner, repo, pull_number: created.number, event: 'COMMENT', body: pr.review_comment });
      } catch (e) {
        core.warning(`Review comment skipped: ${e.message}`);
      }
    }
    if (pr.labels) {
      await github.rest.issues.addLabels({ owner, repo, issue_number: created.number, labels: pr.labels });
    }
    if (pr.merge) {
      await sleep(3000);
      await github.rest.pulls.merge({ owner, repo, pull_number: created.number, merge_method: 'squash' });
    }
  }

  // Release
  const rel = data.release;
  if (rel) {
    let exists = false;
    try {
      await github.rest.repos.getReleaseByTag({ owner, repo, tag: rel.tag });
      exists = true;
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    if (!exists) {
      const { data: release } = await github.rest.repos.createRelease({
        owner, repo, tag_name: rel.tag, target_commitish: base, name: rel.name, body: rel.body,
      });
      for (const asset of rel.assets || []) {
        await github.rest.repos.uploadReleaseAsset({
          owner, repo, release_id: release.id,
          name: path.basename(asset),
          data: fs.readFileSync(path.join(root, asset)),
        });
      }
      summary.releases++;
    }
  }

  core.info(`Created: ${JSON.stringify(summary)}`);
  await core.summary
    .addHeading('Test data created')
    .addTable([
      [{ data: 'Item', header: true }, { data: 'Created in this run', header: true }],
      ...Object.entries(summary).map(([k, v]) => [k, String(v)]),
    ])
    .write();
};
