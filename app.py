import os
import hashlib
import requests
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

app = Flask(__name__, template_folder='templates', static_folder='static')

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
cached_updates = []

# Atom namespace mapping
namespaces = {'atom': 'http://www.w3.org/2005/Atom'}

def generate_id(date_str, type_str, content_str):
    """Generates a stable unique ID based on the content."""
    hash_input = f"{date_str}|{type_str}|{content_str}".encode('utf-8')
    return hashlib.md5(hash_input).hexdigest()

def fetch_and_parse_feed():
    """Fetches the XML feed and parses it into structured updates."""
    global cached_updates
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        xml_data = response.content
    except Exception as e:
        print(f"Error fetching feed: {e}")
        # If fetch fails, return cached copy if available
        if cached_updates:
            return cached_updates, False
        raise e

    try:
        root = ET.fromstring(xml_data)
        updates = []

        for entry in root.findall('atom:entry', namespaces):
            # Extract date and updated time
            date_str = entry.find('atom:title', namespaces)
            date_str = date_str.text.strip() if date_str is not None else "Unknown Date"

            updated_elem = entry.find('atom:updated', namespaces)
            updated_str = updated_elem.text.strip() if updated_elem is not None else ""

            # Extract alternate link
            link_elem = entry.find("atom:link[@rel='alternate']", namespaces)
            if link_elem is None:
                link_elem = entry.find("atom:link", namespaces)
            link_url = link_elem.attrib.get('href', '') if link_elem is not None else ''

            # Extract and parse content
            content_elem = entry.find('atom:content', namespaces)
            if content_elem is None or content_elem.text is None:
                continue

            content_html = content_elem.text
            soup = BeautifulSoup(content_html, 'html.parser')

            current_type = None
            current_blocks = []

            for child in soup.contents:
                # If child is a tag and name is h3, it indicates a new update block type
                if hasattr(child, 'name') and child.name == 'h3':
                    # Save the previous block before starting the new one
                    if current_type and current_blocks:
                        content_str = "".join(str(b) for b in current_blocks).strip()
                        updates.append({
                            'id': generate_id(date_str, current_type, content_str),
                            'date': date_str,
                            'updated_raw': updated_str,
                            'link': link_url,
                            'type': current_type,
                            'content': content_str
                        })
                        current_blocks = []
                    current_type = child.get_text().strip()
                else:
                    # Append sibling nodes (p, ul, a, strings) to current block
                    if current_type:
                        current_blocks.append(child)
                    else:
                        # If content starts before any h3, default type to 'General'
                        current_type = 'General'
                        current_blocks.append(child)

            # Save the final block of the entry
            if current_type and current_blocks:
                content_str = "".join(str(b) for b in current_blocks).strip()
                updates.append({
                    'id': generate_id(date_str, current_type, content_str),
                    'date': date_str,
                    'updated_raw': updated_str,
                    'link': link_url,
                    'type': current_type,
                    'content': content_str
                })

        cached_updates = updates
        return updates, True
    except Exception as e:
        print(f"Error parsing feed: {e}")
        if cached_updates:
            return cached_updates, False
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    # If not refresh and we have cached data, return it
    if not refresh and cached_updates:
        return jsonify({
            'status': 'success',
            'source': 'cache',
            'updates': cached_updates
        })
        
    try:
        updates, success = fetch_and_parse_feed()
        return jsonify({
            'status': 'success' if success else 'warning',
            'source': 'network' if success else 'cache_fallback',
            'updates': updates
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

if __name__ == '__main__':
    # Initialize cache on startup
    try:
        print("Pre-fetching release notes...")
        fetch_and_parse_feed()
        print(f"Loaded {len(cached_updates)} release updates.")
    except Exception as e:
        print(f"Warning: Failed to load release notes on startup: {e}")
        
    app.run(host='127.0.0.1', port=5000, debug=True)
