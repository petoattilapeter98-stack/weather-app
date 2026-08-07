resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "${var.project_name}-oac"
  description                       = "Signs CloudFront's requests to the private ${var.project_name} origin bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# The site has no inline <script> or <style> — public/index.html loads one
# module by src — so the CSP can stay strict. The two things it must permit are
# both Open-Meteo, on two different hosts, hence connect-src:
#
#   api.open-meteo.com           the forecast, public/scripts/weather-api.js
#   geocoding-api.open-meteo.com the city search, public/scripts/geocode.js
#
# The second host is a separate entry because it is a separate origin — there is
# no wildcard here and there should not be. Dropping either breaks the site only
# in the browser, with nothing server-side to notice.
resource "aws_cloudfront_response_headers_policy" "site" {
  name    = "${var.project_name}-security-headers"
  comment = "HSTS, nosniff, referrer policy and a strict CSP for ${var.domain_name}"

  security_headers_config {
    content_security_policy {
      override = true
      content_security_policy = join("; ", [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' data:",
        "connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ])
    }

    strict_transport_security {
      override                   = true
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      preload                    = false
    }

    content_type_options {
      override = true
    }

    frame_options {
      override     = true
      frame_option = "DENY"
    }

    referrer_policy {
      override        = true
      referrer_policy = "strict-origin-when-cross-origin"
    }
  }
}

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  comment             = "${var.project_name} static site"
  default_root_object = "index.html"
  aliases             = [var.domain_name]

  # NA + EU only. Hungary is covered and it is the cheapest price class.
  price_class = "PriceClass_100"

  origin {
    origin_id                = local.origin_id
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  default_cache_behavior {
    target_origin_id       = local.origin_id
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.site.id
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

locals {
  origin_id = "${var.project_name}-s3-origin"
}
