# web_search_tool.py
from ibm_watsonx_orchestrate.agent_builder.tools import tool
import requests
from bs4 import BeautifulSoup
import urllib.parse
import time


@tool()
def web_search(query: str) -> str:
    """Executes a web search using DuckDuckGo, scrapes top 5 results, and returns their content.

    Args:
        query (str): The search query provided by the agent.

    Returns:
        str: A formatted string containing metadata and scraped content from top 5 results.
    """

    encoded_query = urllib.parse.quote_plus(query)
    url = f"https://html.duckduckgo.com/html/?q={encoded_query}"
    headers = {"User-Agent": "Mozilla/5.0"}

    try:
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
    except requests.RequestException as e:
        return f"Search failed: {str(e)}"

    soup = BeautifulSoup(response.text, "html.parser")
    
    # Extract URLs and snippets from search results
    results = []
    result_divs = soup.select("div.result")[:5]  # Get top 5 results
    
    for div in result_divs:
        title_tag = div.select_one("a.result__a")
        snippet_tag = div.select_one("a.result__snippet")
        url_tag = div.select_one("a.result__url")
        
        if title_tag and url_tag:
            title = title_tag.get_text(strip=True)
            snippet = snippet_tag.get_text(strip=True) if snippet_tag else ""
            result_url = url_tag.get("href", "")
            
            # DuckDuckGo wraps URLs, extract actual URL
            if result_url.startswith("//duckduckgo.com/l/?"):
                parsed = urllib.parse.parse_qs(urllib.parse.urlparse(result_url).query)
                result_url = parsed.get("uddg", [""])[0]
            
            results.append({
                "title": title,
                "url": result_url,
                "snippet": snippet
            })

    if not results:
        return "No results found."

    # Build comprehensive output with metadata and content
    output_parts = []
    output_parts.append(f"SEARCH QUERY: {query}")
    output_parts.append(f"TOTAL RESULTS FOUND: {len(results)}")
    output_parts.append("="*100)
    
    # Scrape content from each result URL
    for idx, result in enumerate(results, 1):
        # Add metadata section
        output_parts.append(f"\n[RESULT {idx}]")
        output_parts.append(f"TITLE: {result['title']}")
        output_parts.append(f"URL: {result['url']}")
        output_parts.append(f"SNIPPET: {result['snippet']}")
        output_parts.append("-"*100)
        
        # Scrape and add full content
        content = scrape_page_content(result['url'])
        output_parts.append(f"FULL PAGE CONTENT:")
        output_parts.append(content)
        output_parts.append("="*100)
        
        # Be polite - add small delay between requests
        if idx < len(results):
            time.sleep(1)

    return "\n".join(output_parts)


def scrape_page_content(url: str, max_length: int = 3000) -> str:
    """Scrapes main text content from a webpage.

    Args:
        url (str): The URL to scrape.
        max_length (int): Maximum characters to return per page.

    Returns:
        str: Extracted text content or error message.
    """
    
    if not url or url == "":
        return "No URL available."
    
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
    }
    
    try:
        response = requests.get(url, headers=headers, timeout=10, allow_redirects=True)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.text, "html.parser")
        
        # Remove script, style, nav, footer, and other non-content elements
        for tag in soup(["script", "style", "nav", "footer", "header", "aside", "iframe"]):
            tag.decompose()
        
        # Try to find main content area
        main_content = None
        for selector in ["article", "main", '[role="main"]', ".content", "#content", ".post", ".entry-content"]:
            main_content = soup.select_one(selector)
            if main_content:
                break
        
        # If no main content found, use body
        if not main_content:
            main_content = soup.body
        
        if not main_content:
            return "Could not extract content from page."
        
        # Extract text
        text = main_content.get_text(separator="\n", strip=True)
        
        # Clean up excessive whitespace
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        text = "\n".join(lines)
        
        # Truncate if too long
        if len(text) > max_length:
            text = text[:max_length] + f"\n[TRUNCATED - Original length: {len(text)} characters]"
        
        return text
        
    except requests.Timeout:
        return "Error: Page took too long to load (timeout)."
    except requests.RequestException as e:
        return f"Error scraping page: {str(e)}"
    except Exception as e:
        return f"Error processing page content: {str(e)}"

'''
## New Cleaner Output Format:

SEARCH QUERY: ibm.com -site:ibm.com
TOTAL RESULTS FOUND: 5
====================================================================================================

[RESULT 1]
TITLE: IBM Reviews and Ratings - TrustPilot
URL: https://www.trustpilot.com/review/ibm.com
SNIPPET: See what customers say about IBM products and services. Read authentic reviews...
----------------------------------------------------------------------------------------------------
FULL PAGE CONTENT:
IBM has a rating of 3.5 stars from 450 reviews indicating that most customers are generally 
satisfied with their purchases. Reviewers satisfied with IBM most frequently mention customer 
service, technical support, and cloud solutions...
[TRUNCATED - Original length: 5000 characters]
====================================================================================================

[RESULT 2]
TITLE: IBM - Wikipedia
URL: https://en.wikipedia.org/wiki/IBM
SNIPPET: International Business Machines Corporation is an American multinational technology...
----------------------------------------------------------------------------------------------------
FULL PAGE CONTENT:
International Business Machines Corporation (IBM) is an American multinational technology 
company headquartered in Armonk, New York, with operations in over 175 countries...
[TRUNCATED - Original length: 8500 characters]
====================================================================================================
'''