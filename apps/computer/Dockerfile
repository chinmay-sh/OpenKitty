FROM node:22.22.0-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends bash python3 python3-pip git coreutils fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/* \
    # The computer has no network at run time, so skills get common document libraries here.
    && pip3 install --no-cache-dir --break-system-packages \
        reportlab pypdf pdfplumber python-docx python-pptx openpyxl pandas markdown \
    && mkdir -p /opt/openfuse /workspace \
    && chown 1000:1000 /workspace

COPY files.py /opt/openfuse/files.py
RUN chmod 0555 /opt/openfuse/files.py
# Legacy path, kept so existing installs keep working.
RUN ln -s /opt/openfuse /opt/openmuse

# pip installs (allowed when the computer has internet) go to /workspace/.local and persist.
ENV HOME=/workspace LANG=C.UTF-8 PIP_USER=1 PIP_BREAK_SYSTEM_PACKAGES=1 PATH=/workspace/.local/bin:$PATH
WORKDIR /workspace
USER 1000:1000
VOLUME ["/workspace"]
ENTRYPOINT ["/usr/bin/sleep"]
CMD ["infinity"]
