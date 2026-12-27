#!/usr/bin/env python3
"""Backward-compatible wrapper that delegates to refresh_permits.py."""
import sys
from refresh_permits import main

if __name__ == "__main__":
    sys.exit(main())
