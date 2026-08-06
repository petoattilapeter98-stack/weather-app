# The hosted zone is an input, not something this config creates. Route 53
# Registrar makes a zone automatically when you register a domain and delegates
# the domain to it. Creating a second zone for the same name produces a zone
# with different nameservers that nothing on the internet points at, so records
# written into it — including the ACM validation CNAME — never resolve and
# certificate validation hangs until it times out.
#
# The site is a subdomain, and this is the PARENT zone: weather.wisebeers.com's
# records live in the wisebeers.com zone. Giving the subdomain its own zone is
# the same trap one level down — it would need an NS delegation from the parent
# to resolve, and without one the validation CNAME goes nowhere.
#
# Selected by id, not by name: while a duplicate zone exists a name lookup is
# ambiguous and fails the plan.
data "aws_route53_zone" "site" {
  zone_id = var.hosted_zone_id
}

resource "aws_acm_certificate" "site" {
  provider = aws.us_east_1

  domain_name       = var.domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cert_validation" {
  for_each = {
    for dvo in aws_acm_certificate.site.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  }

  zone_id         = data.aws_route53_zone.site.zone_id
  name            = each.value.name
  type            = each.value.type
  records         = [each.value.record]
  ttl             = 60
  allow_overwrite = true
}

# Blocks the distribution until the certificate is actually issued.
resource "aws_acm_certificate_validation" "site" {
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for record in aws_route53_record.cert_validation : record.fqdn]
}

resource "aws_route53_record" "site_a" {
  zone_id = data.aws_route53_zone.site.zone_id
  name    = var.domain_name
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "site_aaaa" {
  zone_id = data.aws_route53_zone.site.zone_id
  name    = var.domain_name
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = aws_cloudfront_distribution.site.hosted_zone_id
    evaluate_target_health = false
  }
}
