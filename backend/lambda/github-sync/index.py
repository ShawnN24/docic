import json
import boto3
import os
import base64
from typing import List, Dict, Optional
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

# AWS clients at module level for reuse across warm invocations
s3_client = boto3.client('s3')
dynamodb = boto3.resource('dynamodb')
secrets_client = boto3.client('secretsmanager')

def lambda_handler(event, context):
    """
    Sync documentation from GitHub repository to S3.
    Expects: { "owner": "username", "repo": "repo-name", "token": "optional-token" }
    """
    try:
        # Validate environment variables
        bucket_name = os.environ.get('DOCS_BUCKET_NAME')
        table_name = os.environ.get('REPOS_TABLE_NAME')
        secret_name = os.environ.get('GITHUB_TOKEN_SECRET_NAME')
        
        if not all([bucket_name, table_name]):
            raise ValueError("Missing required environment variables")
        
        # Parse request body
        body = json.loads(event.get('body', '{}'))
        owner = body.get('owner')
        repo = body.get('repo')
        user_token = body.get('token')
        
        if not owner or not repo:
            return create_response(400, {'error': 'Missing owner or repo parameter'})
        
        # Get GitHub token (user-provided or from Secrets Manager)
        github_token = user_token
        if not github_token and secret_name:
            try:
                secret_response = secrets_client.get_secret_value(SecretId=secret_name)
                github_token = secret_response['SecretString']
            except Exception as e:
                print(f"Warning: Could not retrieve GitHub token from Secrets Manager: {str(e)}")
        
        # Fetch docs folder contents from GitHub
        docs_files = fetch_github_docs(owner, repo, github_token)
        
        if not docs_files:
            return create_response(404, {'error': 'No docs folder found in repository'})
        
        # Upload files to S3
        uploaded_count = 0
        for file_info in docs_files:
            file_path = file_info['path']
            file_content = file_info['content']
            
            # Store in S3 with repo prefix
            s3_key = f"docs/{owner}/{repo}/{file_path}"
            s3_client.put_object(
                Bucket=bucket_name,
                Key=s3_key,
                Body=file_content,
                ContentType='text/plain',
                Metadata={
                    'github-owner': owner,
                    'github-repo': repo,
                    'github-path': file_path,
                }
            )
            uploaded_count += 1
            print(f"Uploaded: {s3_key}")
        
        # Update repository metadata in DynamoDB
        table = dynamodb.Table(table_name)
        table.put_item(Item={
            'pk': f'REPO#{owner}#{repo}',
            'sk': 'METADATA',
            'owner': owner,
            'repo': repo,
            'last_sync': context.aws_request_id,
            'file_count': uploaded_count,
            'status': 'synced',
        })
        
        return create_response(200, {
            'message': f'Successfully synced {uploaded_count} files from {owner}/{repo}',
            'files_uploaded': uploaded_count,
        })
        
    except ValueError as e:
        print(f"Validation error: {str(e)}")
        return create_response(400, {'error': str(e)})
    except Exception as e:
        print(f"Error syncing GitHub repository: {str(e)}")
        return create_response(500, {'error': 'Internal server error'})


def fetch_github_docs(owner: str, repo: str, token: Optional[str] = None) -> List[Dict]:
    """
    Fetch all files from the docs folder in a GitHub repository.
    Returns list of dicts with 'path' and 'content' keys.
    """
    docs_files = []
    
    # GitHub API endpoint for repository contents
    api_url = f"https://api.github.com/repos/{owner}/{repo}/contents/docs"
    
    headers = {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'AWS-Lambda-GitHub-Sync',
    }
    
    if token:
        headers['Authorization'] = f'token {token}'
    
    try:
        # Fetch docs folder contents
        request = Request(api_url, headers=headers)
        response = urlopen(request)
        contents = json.loads(response.read().decode('utf-8'))
        
        # Process each item in docs folder
        for item in contents:
            if item['type'] == 'file':
                # Fetch file content
                file_content = fetch_file_content(item['download_url'], token)
                if file_content:
                    docs_files.append({
                        'path': item['path'],
                        'content': file_content,
                    })
            elif item['type'] == 'dir':
                # Recursively fetch subdirectory contents
                subdir_files = fetch_directory_recursive(owner, repo, item['path'], token)
                docs_files.extend(subdir_files)
        
        return docs_files
        
    except HTTPError as e:
        if e.code == 404:
            print(f"Docs folder not found in {owner}/{repo}")
            return []
        else:
            print(f"GitHub API error: {e.code} - {e.reason}")
            raise
    except URLError as e:
        print(f"Network error: {str(e)}")
        raise


def fetch_directory_recursive(owner: str, repo: str, path: str, token: Optional[str] = None) -> List[Dict]:
    """Recursively fetch all files from a directory"""
    files = []
    api_url = f"https://api.github.com/repos/{owner}/{repo}/contents/{path}"
    
    headers = {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'AWS-Lambda-GitHub-Sync',
    }
    
    if token:
        headers['Authorization'] = f'token {token}'
    
    try:
        request = Request(api_url, headers=headers)
        response = urlopen(request)
        contents = json.loads(response.read().decode('utf-8'))
        
        for item in contents:
            if item['type'] == 'file':
                file_content = fetch_file_content(item['download_url'], token)
                if file_content:
                    files.append({
                        'path': item['path'],
                        'content': file_content,
                    })
            elif item['type'] == 'dir':
                subdir_files = fetch_directory_recursive(owner, repo, item['path'], token)
                files.extend(subdir_files)
        
        return files
        
    except Exception as e:
        print(f"Error fetching directory {path}: {str(e)}")
        return []


def fetch_file_content(download_url: str, token: Optional[str] = None) -> Optional[str]:
    """Fetch raw file content from GitHub"""
    headers = {'User-Agent': 'AWS-Lambda-GitHub-Sync'}
    
    if token:
        headers['Authorization'] = f'token {token}'
    
    try:
        request = Request(download_url, headers=headers)
        response = urlopen(request)
        return response.read().decode('utf-8')
    except UnicodeDecodeError as e:
        print(f"Skipping binary file (not UTF-8): {download_url}")
        return None
    except Exception as e:
        print(f"Error fetching file content: {str(e)}")
        return None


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
        'body': json.dumps(body),
    }
