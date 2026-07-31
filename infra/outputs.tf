output "name_servers" {
  description = <<-EOT
    Nameservers of the zone this stack writes into. These must match the output of
    `dig NS <domain>`. If they do not, the domain is delegated somewhere else and
    ACM validation will hang — check hosted_zone_id.
  EOT
  value       = data.aws_route53_zone.site.name_servers
}

output "site_url" {
  description = "The finished site."
  value       = "https://${var.domain_name}"
}

output "site_bucket" {
  description = "Origin bucket — the aws s3 sync target."
  value       = aws_s3_bucket.site.bucket
}

output "cloudfront_distribution_id" {
  description = "Needed for cache invalidation after a deploy."
  value       = aws_cloudfront_distribution.site.id
}

output "cloudfront_domain_name" {
  description = "Distribution hostname, useful for testing before DNS delegation completes."
  value       = aws_cloudfront_distribution.site.domain_name
}

output "deploy_role_arn" {
  description = "Role for GitHub Actions to assume. Set as the AWS_DEPLOY_ROLE repository variable."
  value       = aws_iam_role.deploy.arn
}
