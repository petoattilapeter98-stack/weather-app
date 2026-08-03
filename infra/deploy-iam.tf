# A role GitHub Actions assumes via OIDC to publish the site. No long-lived
# access keys exist anywhere in this setup.

resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_github_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]

  # AWS no longer verifies these for the GitHub issuer, but the API still
  # accepts and stores them.
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]
}

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_github_oidc_provider ? 0 : 1

  url = "https://token.actions.githubusercontent.com"
}

locals {
  github_oidc_provider_arn = var.create_github_oidc_provider ? (
    aws_iam_openid_connect_provider.github[0].arn
    ) : (
    data.aws_iam_openid_connect_provider.github[0].arn
  )

  github_owner     = split("/", var.github_repo)[0]
  github_repo_name = split("/", var.github_repo)[1]

  # GitHub issues OIDC tokens whose subject embeds immutable numeric ids:
  #
  #   repo:owner@<owner_id>/repo@<repo_id>:ref:refs/heads/<branch>
  #
  # so that renaming a repo, or deleting it and re-creating one with the same
  # name, cannot be used to assume this role. The older tokens use the plain
  # owner/repo form. Both are accepted: matching only the plain form is what
  # made the first pipeline run fail with "Not authorized to perform
  # sts:AssumeRoleWithWebIdentity", and dropping it entirely would break if
  # GitHub ever falls back.
  #
  # These are exact strings, not wildcards. A wildcard over the ids would give
  # back exactly the impersonation the ids exist to prevent.
  github_oidc_subjects = [
    "repo:${var.github_repo}:ref:refs/heads/${var.github_deploy_branch}",
    "repo:${local.github_owner}@${var.github_owner_id}/${local.github_repo_name}@${var.github_repository_id}:ref:refs/heads/${var.github_deploy_branch}",
  ]
}

data "aws_iam_policy_document" "deploy_assume_role" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.github_oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    # Pinned to one repo and one branch. Without this condition any GitHub
    # repository on the internet could assume the role. Both subject formats
    # are listed because IAM ORs the values of a single condition — see the
    # locals block below for why there are two.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = local.github_oidc_subjects
    }
  }
}

resource "aws_iam_role" "deploy" {
  name               = "${var.project_name}-deploy"
  description        = "GitHub Actions deploy role for ${var.github_repo}"
  assume_role_policy = data.aws_iam_policy_document.deploy_assume_role.json
}

data "aws_iam_policy_document" "deploy" {
  statement {
    sid    = "SyncSiteBucket"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:DeleteObject",
      "s3:GetObject",
    ]
    resources = ["${aws_s3_bucket.site.arn}/*"]
  }

  # aws s3 sync --delete needs to enumerate the bucket to diff it.
  statement {
    sid       = "ListSiteBucket"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.site.arn]
  }

  # GetInvalidation is what `aws cloudfront wait invalidation-completed` polls.
  # Without it the invalidation is still created and still completes — only the
  # waiter fails, which then fails the deploy after the work has already been done.
  statement {
    sid    = "InvalidateDistribution"
    effect = "Allow"
    actions = [
      "cloudfront:CreateInvalidation",
      "cloudfront:GetInvalidation",
    ]
    resources = [aws_cloudfront_distribution.site.arn]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "${var.project_name}-deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}
