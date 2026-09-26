FROM alpine:3.21
RUN apk add --no-cache dnsmasq
CMD ["dnsmasq", "--keep-in-foreground", "--log-facility=-", "--conf-file=/etc/dnsmasq.conf"]
