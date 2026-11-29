#!/usr/bin/env bash
#
# NexTerm Linux Installer
# One-line install command:
#   curl -fsSL https://raw.githubusercontent.com/bozorgi2022/nexterm/main/install.sh | bash
#
set -euo pipefail

REPO="bozorgi2022/nexterm"
APP_NAME="nexterm"
DISPLAY_NAME="NexTerm"

# Colors for terminal output
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
BOLD='\033[1m'
NC='\033[0m' # No Color

echo -e "${CYAN}${BOLD}"
cat << 'EOF'
 _   _           _____                     
| \ | |         |_   _|                    
|  \| | _____  __ | | ___ _ __ _ __ ___    
| . ` |/ _ \ \/ / | |/ _ \ '__| '_ ` _ \   
| |\  |  __/>  <  | |  __/ |  | | | | | |  
\_| \_/\___/_/\_\ \_/\___|_|  |_| |_| |_|  
EOF
echo -e "${NC}${GREEN}Modern SSH, Telnet, Serial & SFTP Client for Network & Linux${NC}\n"

# 1. Check Architecture
ARCH="$(uname -m)"
if [ "$ARCH" != "x86_64" ]; then
    echo -e "${RED}Error: Architecture $ARCH is currently not supported. NexTerm binaries are built for x86_64 (amd64).${NC}" >&2
    exit 1
fi

# 2. Check OS
OS="$(uname -s)"
if [ "$OS" != "Linux" ]; then
    echo -e "${RED}Error: This installer is intended for Linux. For Windows, download the installer from: https://github.com/${REPO}/releases${NC}" >&2
    exit 1
fi

# Helper for sudo
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
    if command -v sudo >/dev/null 2>&1; then
        SUDO="sudo"
    fi
fi

# 3. Detect latest release from GitHub
echo -e "${BLUE}>> Finding latest NexTerm release from GitHub (${REPO})...${NC}"
TMP_DIR="$(mktemp -d -t nexterm-install-XXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

API_URL="https://api.github.com/repos/${REPO}/releases/latest"
RELEASE_JSON="$TMP_DIR/release.json"
if ! curl -fsSL -H "Accept: application/vnd.github.v3+json" "$API_URL" -o "$RELEASE_JSON" 2>/dev/null; then
    curl -fsSL "https://github.com/${REPO}/releases/latest" -o "$TMP_DIR/release_page.html" 2>/dev/null || true
fi

TAG_NAME=""
if [ -s "$RELEASE_JSON" ]; then
    TAG_NAME=$(grep -m1 '"tag_name":' "$RELEASE_JSON" | sed -E 's/.*"tag_name": *"([^"]+)".*/\1/')
fi
if [ -z "$TAG_NAME" ]; then
    TAG_NAME="v0.4.8"
fi

VERSION="${TAG_NAME#v}"
echo -e "   Latest version: ${GREEN}${TAG_NAME}${NC}"

# 4. Method Selection: Debian/Ubuntu (.deb) vs RHEL/Fedora (.rpm) vs Universal (.AppImage)
INSTALLED=false

if command -v dpkg >/dev/null 2>&1 && [ -n "$SUDO" -o "$(id -u)" -eq 0 ]; then
    echo -e "${BLUE}>> Debian/Ubuntu detected. Installing via .deb package...${NC}"
    DEB_URL=""
    if [ -s "$RELEASE_JSON" ]; then
        DEB_URL=$(grep -o "https://[^\"]*${VERSION}[^\"]*\.deb" "$RELEASE_JSON" | head -n1 || true)
    fi
    if [ -z "$DEB_URL" ]; then
        DEB_URL="https://github.com/${REPO}/releases/download/${TAG_NAME}/NexTerm_${VERSION}_amd64-linux.deb"
    fi

    DEB_FILE="$TMP_DIR/nexterm.deb"
    echo -e "   Downloading: ${CYAN}${DEB_URL}${NC}"
    if curl -fSL "$DEB_URL" -o "$DEB_FILE"; then
        echo -e "   Installing package..."
        if command -v apt-get >/dev/null 2>&1; then
            $SUDO apt-get update -qq || true
            $SUDO apt-get install -y "$DEB_FILE" || $SUDO dpkg -i "$DEB_FILE"
        else
            $SUDO dpkg -i "$DEB_FILE"
        fi
        INSTALLED=true
    else
        echo -e "${YELLOW}>> .deb download failed, falling back to universal AppImage...${NC}"
    fi
elif command -v rpm >/dev/null 2>&1 && [ -n "$SUDO" -o "$(id -u)" -eq 0 ]; then
    echo -e "${BLUE}>> RedHat/Fedora detected. Installing via .rpm package...${NC}"
    RPM_URL=""
    if [ -s "$RELEASE_JSON" ]; then
        RPM_URL=$(grep -o "https://[^\"]*${VERSION}[^\"]*\.rpm" "$RELEASE_JSON" | head -n1 || true)
    fi
    if [ -z "$RPM_URL" ]; then
        RPM_URL="https://github.com/${REPO}/releases/download/${TAG_NAME}/NexTerm-${VERSION}-1.x86_64-linux.rpm"
    fi

    RPM_FILE="$TMP_DIR/nexterm.rpm"
    echo -e "   Downloading: ${CYAN}${RPM_URL}${NC}"
    if curl -fSL "$RPM_URL" -o "$RPM_FILE"; then
        echo -e "   Installing package..."
        if command -v dnf >/dev/null 2>&1; then
            $SUDO dnf install -y "$RPM_FILE"
        else
            $SUDO rpm -Uvh "$RPM_FILE"
        fi
        INSTALLED=true
    else
        echo -e "${YELLOW}>> .rpm download failed, falling back to universal AppImage...${NC}"
    fi
fi

# Fallback: Universal AppImage installation
if [ "$INSTALLED" = false ]; then
    echo -e "${BLUE}>> Installing standalone AppImage (Universal Linux)...${NC}"
    APPIMAGE_URL=""
    if [ -s "$RELEASE_JSON" ]; then
        APPIMAGE_URL=$(grep -o "https://[^\"]*${VERSION}[^\"]*\.AppImage" "$RELEASE_JSON" | head -n1 || true)
    fi
    if [ -z "$APPIMAGE_URL" ]; then
        APPIMAGE_URL="https://github.com/${REPO}/releases/download/${TAG_NAME}/NexTerm_${VERSION}_amd64-linux.AppImage"
    fi

    echo -e "   Downloading: ${CYAN}${APPIMAGE_URL}${NC}"

    if [ -n "$SUDO" -o "$(id -u)" -eq 0 ]; then
        TARGET_BIN="/usr/local/bin/nexterm"
        DESKTOP_DIR="/usr/share/applications"
        ICON_DIR="/usr/share/icons/hicolor/512x512/apps"
        $SUDO mkdir -p /usr/local/bin "$DESKTOP_DIR" "$ICON_DIR"
        $SUDO curl -fSL "$APPIMAGE_URL" -o "$TARGET_BIN"
        $SUDO chmod +x "$TARGET_BIN"
        
        # Download icon
        $SUDO curl -fsSL "https://raw.githubusercontent.com/${REPO}/main/src-tauri/icons/icon.png" -o "$ICON_DIR/nexterm.png" || true
        
        # Create Desktop Entry
        $SUDO tee "$DESKTOP_DIR/nexterm.desktop" >/dev/null << 'DESKTOP'
[Desktop Entry]
Name=NexTerm
Comment=Modern SSH, Telnet, Serial & SFTP client
Exec=/usr/local/bin/nexterm %U
Icon=/usr/share/icons/hicolor/512x512/apps/nexterm.png
Terminal=false
Type=Application
Categories=Network;Utility;System;
StartupWMClass=nexterm
Keywords=ssh;telnet;serial;terminal;cisco;sftp;
DESKTOP
        $SUDO chmod 644 "$DESKTOP_DIR/nexterm.desktop"
    else
        TARGET_BIN="$HOME/.local/bin/nexterm"
        DESKTOP_DIR="$HOME/.local/share/applications"
        ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
        mkdir -p "$HOME/.local/bin" "$DESKTOP_DIR" "$ICON_DIR"
        curl -fSL "$APPIMAGE_URL" -o "$TARGET_BIN"
        chmod +x "$TARGET_BIN"
        
        # Download icon
        curl -fsSL "https://raw.githubusercontent.com/${REPO}/main/src-tauri/icons/icon.png" -o "$ICON_DIR/nexterm.png" || true
        
        # Create Desktop Entry
        cat > "$DESKTOP_DIR/nexterm.desktop" << DESKTOP
[Desktop Entry]
Name=NexTerm
Comment=Modern SSH, Telnet, Serial & SFTP client
Exec=$HOME/.local/bin/nexterm %U
Icon=$ICON_DIR/nexterm.png
Terminal=false
Type=Application
Categories=Network;Utility;System;
StartupWMClass=nexterm
Keywords=ssh;telnet;serial;terminal;cisco;sftp;
DESKTOP
        chmod 644 "$DESKTOP_DIR/nexterm.desktop"
    fi
    INSTALLED=true
fi

echo -e "\n${GREEN}${BOLD}✓ NexTerm ${TAG_NAME} installed successfully!${NC}"
echo -e "You can start NexTerm from your application menu or run: ${CYAN}nexterm${NC}\n"
