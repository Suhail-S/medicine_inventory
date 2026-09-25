FROM alpine:3.21
RUN apk add --no-cache avahi avahi-tools dbus && rm -f /etc/avahi/services/*.service
COPY avahi-daemon.conf /etc/avahi/avahi-daemon.conf
COPY https.service /etc/avahi/services/https.service
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
ENV MDNS_HOSTS="meds.local"
ENTRYPOINT ["/entrypoint.sh"]
