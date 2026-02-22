import json
import boto3
import os
from typing import List, Dict
import math

# AWS clients at module level
dynamodb = boto3.resource('dynamodb')
bedrock_runtime = boto3.client('bedrock-runtime')

def lambda_handler(event, context):
    """
    Handle chat requests:
    1. Generate embedding for user query
    2. Find relevant document chunks using cosine similarity
    3. Query Bedrock Claude with context
    4. Return response with CORS headers
    """
    try:
        # Validate environment variables
        table_name = os.environ.get('DOCS_TABLE_NAME')
        if not table_name:
            raise ValueError("DOCS_TABLE_NAME not set")
        
        table = dynamodb.Table(table_name)
        
        # Handle OPTIONS preflight request
        if event.get('requestContext', {}).get('http', {}).get('method') == 'OPTIONS':
            return create_response(200, {'message': 'OK'})
        
        # Parse request body
        body = json.loads(event.get('body', '{}'))
        user_query = body.get('query', '').strip()
        
        if not user_query:
            return create_response(400, {'error': 'Query is required'})
        
        print(f"Processing query: {user_query}")
        
        # Generate embedding for query
        query_embedding = generate_embedding(user_query)
        
        # Retrieve relevant document chunks
        relevant_chunks = find_relevant_chunks(table, query_embedding, top_k=5)
        
        if not relevant_chunks:
            return create_response(200, {
                'response': 'I could not find relevant information in the documentation to answer your question.',
                'sources': []
            })
        
        # Build context from relevant chunks
        context = '\n\n'.join([chunk['content'] for chunk in relevant_chunks])
        sources = list(set([chunk['doc_key'] for chunk in relevant_chunks]))
        
        # Query Claude with context
        response_text = query_claude(user_query, context)
        
        return create_response(200, {
            'response': response_text,
            'sources': sources
        })
        
    except ValueError as e:
        print(f"Validation error: {str(e)}")
        return create_response(400, {'error': str(e)})
    except Exception as e:
        print(f"Error processing chat request: {str(e)}")
        return create_response(500, {'error': 'Internal server error'})


def create_response(status_code: int, body: dict) -> dict:
    """Create HTTP response with CORS headers"""
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
            'Access-Control-Allow-Methods': 'POST,OPTIONS',
        },
        'body': json.dumps(body)
    }


def generate_embedding(text: str) -> List[float]:
    """Generate embedding using Amazon Titan Embeddings V2"""
    try:
        response = bedrock_runtime.invoke_model(
            modelId='amazon.titan-embed-text-v2:0',
            body=json.dumps({
                'inputText': text,
                'dimensions': 512,
                'normalize': True
            })
        )
        
        result = json.loads(response['body'].read())
        return result['embedding']
        
    except Exception as e:
        print(f"Error generating embedding: {str(e)}")
        raise


def cosine_similarity(vec1: List[float], vec2: List) -> float:
    """Calculate cosine similarity between two vectors"""
    # Convert vec2 to floats if it contains Decimals (from DynamoDB)
    vec2_float = [float(x) for x in vec2]
    
    dot_product = sum(a * b for a, b in zip(vec1, vec2_float))
    magnitude1 = math.sqrt(sum(a * a for a in vec1))
    magnitude2 = math.sqrt(sum(b * b for b in vec2_float))
    
    if magnitude1 == 0 or magnitude2 == 0:
        return 0.0
    
    return dot_product / (magnitude1 * magnitude2)


def find_relevant_chunks(table, query_embedding: List[float], top_k: int = 5) -> List[Dict]:
    """Find most relevant document chunks using cosine similarity"""
    try:
        # Scan all chunks (for production, consider using vector database)
        response = table.scan()
        items = response.get('Items', [])
        
        # Calculate similarity scores
        scored_chunks = []
        for item in items:
            if 'embedding' in item and 'content' in item:
                similarity = cosine_similarity(query_embedding, item['embedding'])
                scored_chunks.append({
                    'content': item['content'],
                    'doc_key': item.get('doc_key', 'unknown'),
                    'similarity': similarity
                })
        
        # Sort by similarity and return top k
        scored_chunks.sort(key=lambda x: x['similarity'], reverse=True)
        return scored_chunks[:top_k]
        
    except Exception as e:
        print(f"Error finding relevant chunks: {str(e)}")
        return []


def query_claude(user_query: str, context: str) -> str:
    """Query Claude 3.5 Sonnet with context from documentation"""
    try:
        prompt = f"""You are a helpful assistant that answers questions about project documentation.

Use the following documentation context to answer the user's question. If the answer is not in the context, say so.

Documentation Context:
{context}

User Question: {user_query}

Please provide a clear, concise answer based on the documentation provided."""

        response = bedrock_runtime.invoke_model(
            modelId='anthropic.claude-3-5-sonnet-20241022-v2:0',
            body=json.dumps({
                'anthropic_version': 'bedrock-2023-05-31',
                'max_tokens': 1000,
                'messages': [{
                    'role': 'user',
                    'content': prompt
                }]
            })
        )
        
        result = json.loads(response['body'].read())
        return result['content'][0]['text']
        
    except Exception as e:
        print(f"Error querying Claude: {str(e)}")
        raise
