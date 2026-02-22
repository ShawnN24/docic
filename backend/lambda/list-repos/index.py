import json
import boto3
import os
from typing import List, Dict, Optional
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from decimal import Decimal

# AWS clients at module level
dynamodb = boto3.resource('dynamodb')
secrets_client = boto3.client('secretsmanager')


def decimal_to_int(obj):
    """Convert Decimal objects to int for JSON serialization"""
    if isinstance(obj, Decimal):
        return int(obj)
    raise TypeError

def lambda_handler(event, context):
    """
    List GitHub repositories accessible to the user.
    Expects: { "token": "github-personal-access-token" } or uses stored token
    """
    try:
        table_name = os.environ.get('REPOS_TABLE_NAME')
        secret_name = os.environ.get('GITHUB_TOKEN_SECRET_NAME')
        
        if not table_name:
            raise ValueError("Missing REPOS_TABLE_NAME environment variable")
        
        # Parse request
        body = json.loads(event.get('body', '{}'))
        user_token = body.get('token')
        
        # Get GitHub token
        github_token = user_token
        if not github_token and secret_name:
            try:
                secret_response = secrets_client.get_secret_value(SecretId=secret_name)
                github_token = secret_response['SecretString']
            except Exception as e:
                print(f"Warning: Could not retrieve GitHub token: {str(e)}")
        
        if not github_token:
            return create_response(400, {'error': 'GitHub token required'})
        
        # Fetch repositories from GitHub
        repos = fetch_user_repos(github_token)
        
        # Get synced repositories from DynamoDB
        table = dynamodb.Table(table_name)
        synced_repos = get_synced_repos(table)
        
        # Enrich repo data with sync status
        for repo in repos:
            repo_key = f"{repo['owner']}/{repo['name']}"
            repo['synced'] = repo_key in synced_repos
            if repo['synced']:
                repo['last_sync'] = synced_repos[repo_key].get('last_sync')
                repo['file_count'] = synced_repos[repo_key].get('file_count', 0)
        
        return create_response(200, {
            'repositories': repos,
            'total': len(repos),
        })
        
    except ValueError as e:
        print(f"Validation error: {str(e)}")
        return create_response(400, {'error': str(e)})
    except Exception as e:
        print(f"Error listing repositories: {str(e)}")
        return create_response(500, {'error': 'Internal server error'})


def fetch_user_repos(token: str) -> List[Dict]:
    """Fetch user's GitHub repositories"""
    api_url = "https://api.github.com/user/repos"
    
    headers = {
        'Accept': 'application/vnd.github.v3+json',
        'Authorization': f'token {token}',
        'User-Agent': 'AWS-Lambda-GitHub-Sync',
    }
    
    repos = []
    page = 1
    per_page = 100
    
    try:
        while True:
            paginated_url = f"{api_url}?page={page}&per_page={per_page}&sort=updated"
            request = Request(paginated_url, headers=headers)
            response = urlopen(request)
            page_repos = json.loads(response.read().decode('utf-8'))
            
            if not page_repos:
                break
            
            for repo in page_repos:
                repos.append({
                    'name': repo['name'],
                    'owner': repo['owner']['login'],
                    'full_name': repo['full_name'],
                    'description': repo.get('description', ''),
                    'private': repo['private'],
                    'updated_at': repo['updated_at'],
                    'html_url': repo['html_url'],
                })
            
            # GitHub returns fewer than per_page when on last page
            if len(page_repos) < per_page:
                break
            
            page += 1
        
        return repos
        
    except HTTPError as e:
        print(f"GitHub API error: {e.code} - {e.reason}")
        if e.code == 401:
            raise ValueError("Invalid GitHub token")
        raise
    except Exception as e:
        print(f"Error fetching repositories: {str(e)}")
        raise


def get_synced_repos(table) -> Dict[str, Dict]:
    """Get all synced repositories from DynamoDB"""
    synced = {}
    
    try:
        response = table.scan(
            FilterExpression='begins_with(pk, :prefix) AND sk = :sk',
            ExpressionAttributeValues={
                ':prefix': 'REPO#',
                ':sk': 'METADATA',
            }
        )
        
        for item in response.get('Items', []):
            repo_key = f"{item['owner']}/{item['repo']}"
            synced[repo_key] = {
                'last_sync': item.get('last_sync'),
                'file_count': item.get('file_count', 0),
                'status': item.get('status'),
            }
        
        return synced
        
    except Exception as e:
        print(f"Error fetching synced repos: {str(e)}")
        return {}


def create_response(status_code: int, body: dict) -> dict:
    """Create standardized API response with CORS headers"""
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        },
        'body': json.dumps(body, default=decimal_to_int),
    }
