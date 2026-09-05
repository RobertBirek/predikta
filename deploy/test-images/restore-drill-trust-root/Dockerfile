FROM alpine:3.21

RUN apk add --no-cache bash coreutils util-linux

RUN mkdir -p /usr/local/libexec/restore-drill-trust-root \
  && cp /bin/bash /bin/cp /bin/chmod /bin/chown /usr/bin/env /usr/bin/setpriv /usr/local/libexec/restore-drill-trust-root/ \
  && chmod 0555 /usr/local/libexec/restore-drill-trust-root/bash /usr/local/libexec/restore-drill-trust-root/cp /usr/local/libexec/restore-drill-trust-root/chmod /usr/local/libexec/restore-drill-trust-root/chown /usr/local/libexec/restore-drill-trust-root/env /usr/local/libexec/restore-drill-trust-root/setpriv

COPY entrypoint.sh /usr/local/libexec/restore-drill-trust-root/entrypoint.sh
COPY launcher.sh /usr/local/libexec/restore-drill-trust-root/launcher.sh
RUN chmod 0555 /usr/local/libexec/restore-drill-trust-root/entrypoint.sh /usr/local/libexec/restore-drill-trust-root/launcher.sh

ENTRYPOINT ["/usr/local/libexec/restore-drill-trust-root/bash", "-p", "/usr/local/libexec/restore-drill-trust-root/entrypoint.sh"]
